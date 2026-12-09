import { describe, expect, it } from 'vitest';
import { chanceHintTiles, hintTiles } from '../core/policy/hint';
import { safestTiles } from '../core/policy/safest';
import { progressChances } from '../core/policy/progress';
import { solve } from '../core/solver';
import type { SolverResult } from '../core/solver';
import { createGame } from '../core/game';
import { gameFromLayout } from '../core/testing/layout';
import { CLOSED, FLAGGED, MINE } from '../core/types';
import type { BoardView, TileIndex } from '../core/types';
import { ASSIST_STORAGE_KEY } from './assist';
import {
  getBestTime,
  recordTime,
  STORAGE_KEY as BEST_TIMES_STORAGE_KEY,
} from './bestTimes';
import { BOARD_STORAGE_KEY } from './board';
import { getTally, recordResult, RESULTS_STORAGE_KEY } from './results';
import { SAFETY_STORAGE_KEY } from './safety';
import { START_STORAGE_KEY } from './start';
import { THEME_STORAGE_KEY } from './theme';
import type { StorageLike } from './bestTimes';
import { GameSession } from './session.svelte';
import type { Clock, SessionOptions } from './session.svelte';
import type { SolverClient } from './solverClient';
import { TIME_LIMIT_MS } from './time';

/** A solver client whose answers the test hands out by hand. */
function manualClient() {
  const calls: {
    view: BoardView;
    /** Whether the progress chances were asked for as well. */
    progress: boolean;
    /** Answers with the result and, if given, the progress chances. */
    resolve: (
      result: SolverResult | null,
      progress?: Float64Array | null,
    ) => void;
  }[] = [];
  const hints: {
    view: BoardView;
    /** `null`: a hint by the chance of a mine alone. */
    safety: number | null;
    resolve: (tiles: TileIndex[] | null) => void;
  }[] = [];
  const log = { cancelled: 0, disposed: 0 };
  const client: SolverClient = {
    solve: (view, progress) =>
      new Promise((resolve) => {
        calls.push({
          view,
          progress,
          resolve: (result, chances = null) =>
            resolve(result === null ? null : { result, progress: chances }),
        });
      }),
    hint: (view, safety) =>
      new Promise((resolve) => {
        hints.push({ view, safety, resolve });
      }),
    cancel: () => {
      log.cancelled++;
    },
    dispose: () => {
      log.disposed++;
    },
  };
  return { calls, hints, log, client };
}

/** A solver client that answers at once with the real solver. */
const instantClient: SolverClient = {
  solve: (view, progress) => {
    const result = solve(view);
    return Promise.resolve({
      result,
      progress: progress ? progressChances(view, result) : null,
    });
  },
  hint: (view, safety) =>
    Promise.resolve(
      safety === null
        ? chanceHintTiles(view, solve(view))
        : hintTiles(view, solve(view), safety),
    ),
  cancel: () => {},
  dispose: () => {},
};

function fakeClock() {
  let time = 1_000_000;
  const timers = new Map<() => void, { due: number; period: number }>();
  const clock: Clock = {
    now: () => time,
    every(period, tick) {
      timers.set(tick, { due: time + period, period });
      return () => timers.delete(tick);
    },
  };
  /** Moves time on, firing each timer whenever it falls due. */
  const advance = (ms: number): void => {
    const end = time + ms;
    for (;;) {
      let next: (() => void) | undefined;
      let due = end;
      for (const [tick, timer] of timers) {
        if (timer.due <= due) {
          next = tick;
          due = timer.due;
        }
      }
      if (next === undefined) break;
      const timer = timers.get(next)!;
      time = timer.due;
      timer.due += timer.period;
      next();
    }
    time = end;
  };
  return { clock, advance, running: () => timers.size };
}

function memoryStorage(): StorageLike {
  const items = new Map<string, string>();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      items.set(key, value);
    },
    removeItem: (key) => {
      items.delete(key);
    },
  };
}

/** Lets promise callbacks run. */
const settle = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0));

// Opening tile 7 opens the lower two rows and stops there: tiles 0 and 2 are
// then provably mines and tile 1 provably safe. Opening tile 1 wins.
const TWO_MINES = ['*.*', '...', '...'];
// One click on tile 8 opens everything safe and wins.
const ONE_CLICK = ['*..', '...', '...'];
// After opening tiles 1 and 3 nothing is certain, and tile 2 is the least
// likely mine (1/3 against 2/3 everywhere else).
const UNCERTAIN = ['..*..**'];
// After opening tile 0 (a 1), tiles 2, 3, 6 and 7 are the least likely mines.
// Opening 2 or 6 always proves another tile safe; a corner (3 or 7) never does.
const TIED = ['....', '.*.*'];

function setup(
  layout: string[],
  client: SolverClient = instantClient,
  options: SessionOptions = {},
) {
  const time = fakeClock();
  const storage = memoryStorage();
  let randomValue = 0;
  const session = new GameSession({
    solverClient: client,
    clock: time.clock,
    storage,
    createGame: () => gameFromLayout(layout),
    random: () => randomValue,
    ...options,
  });
  return {
    session,
    storage,
    ...time,
    setRandom(value: number) {
      randomValue = value;
    },
  };
}

describe('GameSession moves and solving', () => {
  it('starts ready, with nothing solved', () => {
    const { session, running } = setup(TWO_MINES);
    expect(session.status).toBe('ready');
    expect(session.solver).toBeNull();
    expect(session.solving).toBe(false);
    expect(session.outcome).toBeNull();
    expect(session.minesRemaining).toBe(2);
    expect(session.timeText).toBe('00:00');
    expect(session.view.cells.every((cell) => cell === CLOSED)).toBe(true);
    expect(running()).toBe(0);
  });

  it('asks for a solve after a reveal that changes the board', async () => {
    const { calls, client } = manualClient();
    const { session } = setup(TWO_MINES, client);
    session.reveal(7);
    expect(session.status).toBe('playing');
    expect(session.solving).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.view).toEqual(session.view);

    // Revealing an open tile changes nothing, so nothing is asked.
    session.reveal(7);
    expect(calls).toHaveLength(1);

    calls[0]!.resolve(solve(calls[0]!.view));
    await settle();
    expect(session.solving).toBe(false);
    expect(session.solver?.status).toBe('ok');
  });

  it('does not solve when a flag is toggled', () => {
    const { calls, client } = manualClient();
    const { session } = setup(TWO_MINES, client);
    session.toggleFlag(0);
    expect(session.minesRemaining).toBe(1);
    session.reveal(7);
    session.toggleFlag(1);
    session.toggleFlag(1);
    expect(calls).toHaveLength(1);
    expect(session.view.cells[0]).toBe(FLAGGED);
  });

  it('flags the mines the solver proves, at full help', async () => {
    const { session } = setup(TWO_MINES);
    session.reveal(7);
    await settle();
    expect(session.solver?.mines).toEqual([0, 2]);
    expect(session.view.cells[0]).toBe(FLAGGED);
    expect(session.view.cells[2]).toBe(FLAGGED);
    expect(session.view.cells[1]).toBe(CLOSED);
    expect(session.minesRemaining).toBe(0);
  });

  it('leaves the player’s own flags alone when auto-flagging', async () => {
    const { session } = setup(TWO_MINES);
    session.toggleFlag(0); // right
    session.toggleFlag(1); // wrong, and the solver knows it
    session.reveal(7);
    await settle();
    expect(session.view.cells[0]).toBe(FLAGGED);
    expect(session.view.cells[1]).toBe(FLAGGED);
    expect(session.view.cells[2]).toBe(FLAGGED);
    expect(session.minesRemaining).toBe(-1);
  });

  it('flags them where the tiles show the chance of a mine too', async () => {
    const { session } = setup(TWO_MINES, instantClient, { assist: 'chances' });
    session.reveal(7);
    await settle();
    expect(session.view.cells[0]).toBe(FLAGGED);
    expect(session.view.cells[2]).toBe(FLAGGED);
    expect(session.minesRemaining).toBe(0);
  });

  it('does not flag where the tiles show no figure', async () => {
    const { session } = setup(TWO_MINES);
    session.setAssist('hints');
    session.reveal(7);
    await settle();
    expect(session.solver?.mines).toEqual([0, 2]);
    expect(session.view.cells[0]).toBe(CLOSED);
    expect(session.minesRemaining).toBe(2);
  });

  it('ignores superseded and out-of-date answers', async () => {
    const { calls, client } = manualClient();
    const { session } = setup(UNCERTAIN, client);
    session.reveal(1);
    session.reveal(3);
    expect(calls).toHaveLength(2);

    // The real client answers the overtaken request with null.
    calls[0]!.resolve(null);
    await settle();
    expect(session.solver).toBeNull();
    expect(session.solving).toBe(true);

    calls[1]!.resolve(solve(calls[1]!.view));
    await settle();
    expect(session.solving).toBe(false);
    const current = session.solver;
    expect(current).not.toBeNull();

    // Even a real answer is dropped once a newer request has gone out.
    session.reveal(4);
    session.newGame();
    calls[2]!.resolve(solve(calls[2]!.view));
    await settle();
    expect(session.solver).toBeNull();
    expect(session.solving).toBe(false);
  });

  it('chords through the engine and solves afterwards', async () => {
    // Tile 4 shows 1 with the mine at 0 flagged: chording opens the rest.
    const { session } = setup(['*..', '...', '...']);
    session.toggleFlag(0);
    session.reveal(4);
    expect(session.status).toBe('playing');
    session.chord(4);
    expect(session.status).toBe('won');
  });

  it('newGame resets everything and abandons the solve in flight', async () => {
    const { calls, hints, log, client } = manualClient();
    const { session, advance, running } = setup(UNCERTAIN, client);
    session.reveal(1);
    advance(5000);
    session.requestHint();
    hints[0]!.resolve([2]);
    await settle();
    expect(session.elapsedMs).toBe(5000);
    expect(session.hint).toBe(2);
    expect(calls).toHaveLength(1);

    session.newGame();
    expect(log.cancelled).toBe(1);
    expect(session.status).toBe('ready');
    expect(session.solver).toBeNull();
    expect(session.solving).toBe(false);
    expect(session.elapsedMs).toBe(0);
    expect(session.hint).toBeNull();
    expect(session.outcome).toBeNull();
    expect(running()).toBe(0);
  });

  it('newGame can change the board', () => {
    const configs: unknown[] = [];
    const session = new GameSession({
      solverClient: instantClient,
      storage: null,
      createGame: (config) => {
        configs.push(config);
        return gameFromLayout(ONE_CLICK);
      },
    });
    session.newGame({ rows: 16, cols: 16, mines: 40 });
    expect(configs).toEqual([
      { rows: 9, cols: 9, mines: 10 },
      { rows: 16, cols: 16, mines: 40 },
    ]);
  });

  it('creates real random games by default', () => {
    const session = new GameSession({
      solverClient: instantClient,
      storage: null,
      config: { rows: 5, cols: 6, mines: 4 },
    });
    expect(session.config).toEqual({ rows: 5, cols: 6, mines: 4 });
    session.reveal(0);
    expect(session.status).not.toBe('lost');
    session.dispose();
  });
});

describe('GameSession hints', () => {
  it('offers a corner before the first move', () => {
    const { session, setRandom } = setup(TWO_MINES);
    const seen = [0, 0.3, 0.6, 0.99].map((value) => {
      setRandom(value);
      session.requestHint();
      return session.hint;
    });
    expect(seen).toEqual([0, 2, 6, 8]);
  });

  it('skips a flagged corner, and offers a side when all four are flagged', () => {
    const { session, setRandom } = setup(TWO_MINES);
    session.toggleFlag(0);
    session.requestHint();
    expect(session.hint).toBe(2);
    for (const corner of [2, 6, 8]) session.toggleFlag(corner);
    // Never tile 4 in the middle.
    const seen = [0, 0.3, 0.5, 0.99].map((value) => {
      setRandom(value);
      session.requestHint();
      return session.hint;
    });
    expect(seen).toEqual([1, 3, 5, 7]);
  });

  it('prefers a tile that is proven safe', async () => {
    const { session, setRandom } = setup(TWO_MINES);
    session.setAssist('hints');
    session.reveal(7);
    await settle();
    for (const value of [0, 0.5, 0.99]) {
      setRandom(value);
      session.requestHint();
      await settle();
      expect(session.hint).toBe(1);
    }
  });

  it('otherwise picks the least likely mine', async () => {
    const { session, setRandom } = setup(UNCERTAIN);
    session.reveal(1);
    session.reveal(3);
    await settle();
    expect(session.solver?.safe).toEqual([]);
    for (const value of [0, 0.5, 0.99]) {
      setRandom(value);
      session.requestHint();
      await settle();
      expect(session.hint).toBe(2);
    }
  });

  it('among equally likely tiles, takes one likely to prove another safe', async () => {
    const { session, setRandom } = setup(TIED);
    session.reveal(0);
    await settle();
    expect(session.solver?.safe).toEqual([]);
    const seen: (number | null)[] = [];
    for (const value of [0, 0.49, 0.5, 0.99]) {
      setRandom(value);
      session.requestHint();
      await settle();
      seen.push(session.hint);
    }
    // Never the corners 3 and 7, which the border rule would take.
    expect(seen).toEqual([2, 2, 6, 6]);
  });

  it('chooses at random among equally good tiles', async () => {
    // Tile 3 shows 1; tiles 0, 1 and 2 are each a mine with probability 1/3.
    const { session, setRandom } = setup(['*.', '..']);
    session.reveal(3);
    await settle();
    const seen = new Set<number | null>();
    for (const value of [0, 0.4, 0.99]) {
      setRandom(value);
      session.requestHint();
      await settle();
      seen.add(session.hint);
    }
    expect(seen).toEqual(new Set([0, 1, 2]));
  });

  describe('when the solver could not rate every tile', () => {
    // One unit of work pays for the group on the left and not for the one
    // on the right, so the answer is partial: tiles 0, 1 and 9 have a value
    // and the other eleven closed tiles have none.
    const cutShort: SolverClient = {
      solve: (view) =>
        Promise.resolve({
          result: solve(view, { nodeBudget: 1 }),
          progress: null,
        }),
      hint: (view, safety) =>
        Promise.resolve(
          hintTiles(view, solve(view, { nodeBudget: 1 }), safety ?? undefined),
        ),
      cancel: () => {},
      dispose: () => {},
    };
    const rated = [0, 1, 9];

    async function hints(layout: string[]): Promise<Set<number | null>> {
      const { session, setRandom } = setup(layout, cutShort);
      session.reveal(8);
      session.reveal(13);
      await settle();
      expect(session.solver?.status).toBe('partial');
      for (const tile of rated) {
        expect(session.solver?.probabilities[tile]).not.toBeNaN();
      }
      const seen = new Set<number | null>();
      for (const value of [0, 0.3, 0.6, 0.99]) {
        setRandom(value);
        session.requestHint();
        await settle();
        seen.add(session.hint);
      }
      return seen;
    }

    it('passes over rated tiles that are worse than the rest on average', async () => {
      // Rated tiles: 2 mines in 3. The rest: the third mine among 11 tiles.
      const seen = await hints(['**....*.', '........']);
      expect(seen.size).toBeGreaterThan(1);
      for (const tile of rated) expect(seen.has(tile)).toBe(false);
    });

    it('prefers rated tiles that are better than the rest on average', async () => {
      // Rated tiles: 1 mine in 3. The rest: 6 mines among 11 tiles. Of the
      // rated tiles, 0 is the corner, and a hint takes a corner first.
      const seen = await hints(['*.**..**', '..**....']);
      expect(seen).toEqual(new Set([0]));
    });
  });

  it('never offers a flagged tile or a proven mine', async () => {
    const { session } = setup(TWO_MINES);
    session.reveal(7);
    await settle();
    // Tiles 0 and 2 are flagged mines; flag the safe one too.
    session.toggleFlag(1);
    session.requestHint();
    await settle();
    expect(session.hint).toBeNull();
  });

  it('asks the worker once for a position, and picks again from its answer', async () => {
    const { hints, client } = manualClient();
    const { session, setRandom } = setup(TIED, client);
    session.reveal(0);
    session.requestHint();
    // The answer is on its way: asking again changes nothing.
    session.requestHint();
    expect(hints).toHaveLength(1);
    expect(hints[0]!.view).toEqual(session.view);
    expect(session.hint).toBeNull();

    hints[0]!.resolve([2, 6]);
    await settle();
    expect(session.hint).toBe(2);
    setRandom(0.99);
    session.requestHint();
    expect(session.hint).toBe(6);
    expect(hints).toHaveLength(1);
  });

  it('drops an answer that arrives after a move, a flag or a new game', async () => {
    const { hints, client } = manualClient();
    const { session } = setup(TIED, client);
    session.reveal(0);

    session.requestHint();
    session.reveal(2);
    hints[0]!.resolve([2, 6]);
    await settle();
    expect(session.hint).toBeNull();

    // A flag changes the tiles to choose from, so the worker is asked again.
    session.requestHint();
    session.toggleFlag(6);
    hints[1]!.resolve([3, 6, 7]);
    await settle();
    expect(session.hint).toBeNull();
    session.requestHint();
    expect(hints).toHaveLength(3);
    expect(hints[2]!.view.cells[6]).toBe(FLAGGED);

    session.newGame();
    hints[2]!.resolve([3, 7]);
    await settle();
    expect(session.hint).toBeNull();
  });

  it('keeps the hint that is showing when a flag is set, and asks afresh', async () => {
    const { hints, client } = manualClient();
    const { session } = setup(TIED, client);
    session.reveal(0);
    session.requestHint();
    hints[0]!.resolve([2, 6]);
    await settle();
    expect(session.hint).toBe(2);

    session.toggleFlag(7);
    expect(session.hint).toBe(2);
    session.requestHint();
    expect(hints).toHaveLength(2);
  });

  it('never points at a tile that was flagged since the worker answered', async () => {
    const { calls, hints, client } = manualClient();
    const { session } = setup(TWO_MINES, client);
    session.reveal(7);
    session.requestHint();
    // Not what the worker would say, nor before the solve, but the session
    // has to cope.
    hints[0]!.resolve([0, 1]);
    await settle();
    expect(session.hint).toBe(0);
    // The solve's answer flags tiles 0 and 2 without going through toggleFlag.
    calls[0]!.resolve(solve(calls[0]!.view));
    await settle();
    expect(session.view.cells[0]).toBe(FLAGGED);
    session.requestHint();
    expect(session.hint).toBe(1);
    expect(hints).toHaveLength(1);
  });

  it('asks again after the worker failed', async () => {
    const { hints, client } = manualClient();
    const { session } = setup(TIED, client);
    session.reveal(0);
    session.requestHint();
    hints[0]!.resolve(null);
    await settle();
    expect(session.hint).toBeNull();
    session.requestHint();
    expect(hints).toHaveLength(2);
  });

  it('is cleared by the next move, and absent once the game is over', async () => {
    const { session } = setup(TWO_MINES);
    session.reveal(7);
    await settle();
    session.requestHint();
    await settle();
    expect(session.hint).toBe(1);
    session.toggleFlag(4); // an open tile: nothing happens
    expect(session.hint).toBe(1);
    session.reveal(1);
    expect(session.status).toBe('won');
    expect(session.hint).toBeNull();
    session.requestHint();
    await settle();
    expect(session.hint).toBeNull();
  });
});

describe('GameSession timer and outcome', () => {
  it('starts timing on the first reveal and ticks once a second', () => {
    const { session, advance, running } = setup(UNCERTAIN);
    advance(30_000);
    expect(session.elapsedMs).toBe(0);
    session.toggleFlag(0);
    expect(running()).toBe(0);

    session.reveal(1);
    expect(running()).toBe(1);
    advance(999);
    expect(session.timeText).toBe('00:00');
    advance(1);
    expect(session.timeText).toBe('00:01');
    advance(75_000);
    expect(session.timeText).toBe('01:16');
  });

  it('stops on a win and reports the time as a new best', () => {
    const { session, advance, running, storage } = setup(TWO_MINES);
    session.reveal(7);
    advance(12_300);
    session.reveal(1);
    expect(session.status).toBe('won');
    expect(running()).toBe(0);
    expect(session.outcome).toEqual({
      status: 'won',
      timeMs: 12_300,
      assist: 'full',
      hinted: false,
      hints: 0,
      bestMs: 12_300,
      isNewBest: true,
      tally: { won: 1, lost: 0 },
      cheated: false,
    });
    expect(session.elapsedMs).toBe(12_300);
    expect(getBestTime('3x3x2', storage)).toBe(12_300);

    advance(60_000);
    expect(session.elapsedMs).toBe(12_300);
  });

  it('compares later wins with the best time', () => {
    const { session, advance } = setup(TWO_MINES);
    const win = (ms: number) => {
      session.newGame();
      session.reveal(7);
      advance(ms);
      session.reveal(1);
      return session.outcome;
    };
    expect(win(20_000)).toMatchObject({ bestMs: 20_000, isNewBest: true });
    expect(win(30_000)).toMatchObject({
      timeMs: 30_000,
      bestMs: 20_000,
      isNewBest: false,
    });
    expect(win(8000)).toMatchObject({ bestMs: 8000, isNewBest: true });
  });

  it('reports a loss with the standing best time and records nothing', () => {
    const { session, advance, storage, running } = setup(TWO_MINES);
    recordTime('3x3x2', 9000, storage);
    session.reveal(7);
    advance(4000);
    session.reveal(0);
    expect(session.status).toBe('lost');
    expect(running()).toBe(0);
    expect(session.outcome).toEqual({
      status: 'lost',
      timeMs: 4000,
      assist: 'full',
      hinted: false,
      hints: 0,
      bestMs: 9000,
      isNewBest: false,
      tally: { won: 0, lost: 1 },
      cheated: false,
    });
    expect(getBestTime('3x3x2', storage)).toBe(9000);
    expect(session.view.cells[2]).toBe(MINE);
  });

  it('reports a loss with no best time when there is none', () => {
    const { session } = setup(TWO_MINES);
    session.reveal(7);
    session.reveal(0);
    expect(session.outcome).toMatchObject({ status: 'lost', bestMs: null });
  });

  it('handles a game won by its first click', () => {
    const { session, running } = setup(ONE_CLICK);
    session.reveal(8);
    expect(session.status).toBe('won');
    expect(running()).toBe(0);
    expect(session.outcome).toMatchObject({ timeMs: 0, isNewBest: true });
  });

  it('abandons the solver when the game ends', async () => {
    const { calls, log, client } = manualClient();
    const { session } = setup(TWO_MINES, client);
    session.reveal(7);
    session.reveal(1);
    expect(session.status).toBe('won');
    expect(log.cancelled).toBe(1);
    expect(session.solving).toBe(false);
    // The answer to the last question arrives too late to matter.
    calls[0]!.resolve(solve(calls[0]!.view));
    await settle();
    expect(session.solver).toBeNull();
    expect(session.view.cells[0]).toBe(CLOSED);
  });

  it('forces a loss at 59:59', () => {
    const { session, advance, running } = setup(UNCERTAIN);
    session.reveal(1);
    advance(TIME_LIMIT_MS - 1000);
    expect(session.status).toBe('playing');
    expect(session.timeText).toBe('59:58');
    advance(1000);
    expect(session.status).toBe('lost');
    expect(session.timeText).toBe('59:59');
    expect(session.outcome).toMatchObject({
      status: 'lost',
      timeMs: TIME_LIMIT_MS,
    });
    expect(running()).toBe(0);
    // The mines are shown, as after any loss.
    expect(session.view.cells[2]).toBe(MINE);

    // Moves after the end do nothing.
    session.reveal(0);
    expect(session.view.cells[0]).toBe(CLOSED);
  });

  it('resets the best time of the current board only', () => {
    const { session, storage } = setup(TWO_MINES);
    recordTime('9x9x10', 50_000, storage);
    session.reveal(7);
    session.reveal(1);
    expect(session.outcome?.isNewBest).toBe(true);

    session.resetBestTime();
    expect(session.outcome).toMatchObject({ bestMs: null, isNewBest: false });
    expect(getBestTime('3x3x2', storage)).toBeNull();
    expect(getBestTime('9x9x10', storage)).toBe(50_000);
  });

  it('dispose stops the timer and the solver client', async () => {
    const { calls, log, client } = manualClient();
    const { session, running } = setup(UNCERTAIN, client);
    session.reveal(1);
    session.dispose();
    expect(running()).toBe(0);
    expect(log.disposed).toBe(1);
    calls[0]!.resolve(solve(calls[0]!.view));
    await settle();
    expect(session.solver).toBeNull();
  });
});

// After opening tile 5 (a 2, with both mines beside it) tiles 3, 7 and 11
// are provably safe. With those open, tile 1 is.
const SAFE_APART = ['*.*.', '....', '....'];

describe('GameSession having the solver play', () => {
  it('opens every tile proven safe as one move, and marks the game', async () => {
    const { calls, hints, client } = manualClient();
    const { session } = setup(SAFE_APART, client);
    session.reveal(5);
    calls[0]!.resolve(solve(calls[0]!.view));
    await settle();
    expect(session.solver!.safe).toEqual([3, 7, 11]);
    expect(session.cheated).toBe(false);

    session.autoMove();
    const cells = session.view.cells;
    expect([cells[3], cells[7], cells[11]]).toEqual([1, 1, 0]);
    expect(cells[1]).toBe(CLOSED);
    expect(session.status).toBe('playing');
    expect(session.cheated).toBe(true);
    // One move, so one solve, and no hint was needed.
    expect(calls).toHaveLength(2);
    expect(hints).toHaveLength(0);

    // Until that solve answers, the old answer has nothing left to open, so
    // a hint is asked for, of the position as it is.
    const game = session.game;
    session.autoMove();
    expect(session.game).toBe(game);
    expect(calls).toHaveLength(2);
    expect(hints).toHaveLength(1);
    expect(hints[0]!.view).toEqual(session.view);

    // The answer proves a tile safe, which is opened without the hint.
    calls[1]!.resolve(solve(calls[1]!.view));
    await settle();
    session.autoMove();
    expect(session.view.cells[1]).toBe(2);
    expect(session.status).toBe('won');
  });

  it('leaves a flagged tile closed, as a click does', async () => {
    const { session } = setup(SAFE_APART);
    session.reveal(5);
    await settle();
    session.toggleFlag(7);
    session.autoMove();
    const cells = session.view.cells;
    expect([cells[3], cells[7], cells[11]]).toEqual([1, FLAGGED, 0]);
  });

  it('with no tile proven safe, shows a hint, and opens it when called again', async () => {
    const { hints, client } = manualClient();
    const { session } = setup(TIED, client);
    session.reveal(0);
    const game = session.game;

    session.autoMove();
    expect(session.game).toBe(game);
    expect(session.cheated).toBe(true);
    expect(hints).toHaveLength(1);
    // Nothing to open until the hint is there, and it is asked for once.
    session.autoMove();
    expect(session.game).toBe(game);
    expect(hints).toHaveLength(1);

    hints[0]!.resolve([2, 6]);
    await settle();
    expect(session.hint).toBe(2);
    expect(session.game).toBe(game);

    session.autoMove();
    expect(session.view.cells[2]).toBe(2);
    expect(session.hint).toBeNull();
    expect(session.status).toBe('playing');
  });

  it('opens a hint that was asked for with Enter', async () => {
    const { session } = setup(TIED);
    session.reveal(0);
    await settle();
    session.requestHint();
    await settle();
    expect(session.hint).toBe(2);
    expect(session.cheated).toBe(false);
    session.autoMove();
    expect(session.view.cells[2]).toBe(2);
    expect(session.cheated).toBe(true);
  });

  it('opens the hinted tile even when it is a mine', async () => {
    const { session, storage } = setup(UNCERTAIN);
    session.reveal(1);
    session.reveal(3);
    await settle();
    expect(session.solver!.safe).toEqual([]);
    session.autoMove();
    await settle();
    // The least likely mine, and a mine all the same.
    expect(session.hint).toBe(2);
    session.autoMove();
    expect(session.status).toBe('lost');
    expect(session.outcome).toMatchObject({
      status: 'lost',
      cheated: true,
      tally: { won: 0, lost: 0 },
    });
    expect(getTally('1x7x3+hint', storage)).toEqual({ won: 0, lost: 0 });
  });

  it('plays from the first move: a corner is hinted, then opened', () => {
    const { session, setRandom, running } = setup(TWO_MINES);
    setRandom(0.6);
    session.autoMove();
    expect(session.status).toBe('ready');
    expect(session.hint).toBe(6);
    expect(session.cheated).toBe(true);
    expect(running()).toBe(0);

    session.autoMove();
    expect(session.status).toBe('playing');
    expect(session.view.cells[6]).toBe(0);
    expect(running()).toBe(1);
  });

  it('picks another tile when the hinted one was flagged since', async () => {
    const { hints, client } = manualClient();
    const { session } = setup(TIED, client);
    session.reveal(0);
    session.autoMove();
    hints[0]!.resolve([2, 6]);
    await settle();
    expect(session.hint).toBe(2);

    session.toggleFlag(2);
    const game = session.game;
    session.autoMove();
    expect(session.game).toBe(game);
    // The flag changed the tiles to choose from, so the worker is asked.
    expect(hints).toHaveLength(2);
    hints[1]!.resolve([6]);
    await settle();
    expect(session.hint).toBe(6);
    session.autoMove();
    expect(session.view.cells[2]).toBe(FLAGGED);
    expect(session.view.cells[6]).not.toBe(CLOSED);
  });

  it('does nothing, and marks nothing, with solver help off', async () => {
    const { hints, client } = manualClient();
    const { session } = setup(SAFE_APART, client, { assist: 'off' });
    session.autoMove();
    expect(session.hint).toBeNull();
    session.reveal(5);
    const game = session.game;
    session.autoMove();
    expect(session.game).toBe(game);
    expect(session.cheated).toBe(false);
    expect(hints).toHaveLength(0);
  });

  it('does nothing once the game is over', () => {
    const { session } = setup(TWO_MINES);
    session.reveal(7);
    session.reveal(1);
    expect(session.status).toBe('won');
    session.autoMove();
    expect(session.cheated).toBe(false);
    expect(session.outcome).toMatchObject({ cheated: false });
  });

  it('keeps no time and counts no win for a game it played in', async () => {
    const { session, advance, storage } = setup(TWO_MINES);
    recordTime('3x3x2', 50_000, storage);
    recordResult('3x3x2', false, storage);
    session.reveal(7);
    await settle();
    advance(12_300);
    session.autoMove();
    expect(session.status).toBe('won');
    expect(session.outcome).toEqual({
      status: 'won',
      timeMs: 12_300,
      assist: 'full',
      hinted: false,
      hints: 0,
      // What the games played by hand left, which this one is not among.
      bestMs: 50_000,
      isNewBest: false,
      tally: { won: 0, lost: 1 },
      cheated: true,
    });
    expect(getBestTime('3x3x2', storage)).toBe(50_000);
    expect(getTally('3x3x2', storage)).toEqual({ won: 0, lost: 1 });
  });

  it('counts no loss for it either, and starts the next game unmarked', async () => {
    const { session, storage } = setup(SAFE_APART);
    session.reveal(5);
    await settle();
    session.autoMove();
    session.reveal(0);
    expect(session.outcome).toMatchObject({
      status: 'lost',
      cheated: true,
      tally: { won: 0, lost: 0 },
    });
    expect(getTally('3x4x2', storage)).toEqual({ won: 0, lost: 0 });

    session.newGame();
    expect(session.cheated).toBe(false);
    session.reveal(5);
    session.reveal(0);
    expect(session.outcome).toMatchObject({
      status: 'lost',
      cheated: false,
      tally: { won: 0, lost: 1 },
    });
  });

  it('counts nothing at the time limit either', async () => {
    const { session, advance, storage } = setup(TIED);
    session.reveal(0);
    await settle();
    session.autoMove();
    advance(TIME_LIMIT_MS);
    expect(session.outcome).toMatchObject({ status: 'lost', cheated: true });
    expect(storage.getItem(RESULTS_STORAGE_KEY)).toBeNull();
  });
});

describe('GameSession games with a hint', () => {
  it('marks a game when a hint shows, not when one is only asked for', async () => {
    const { hints, client } = manualClient();
    const { session } = setup(TIED, client);
    session.reveal(0);
    session.requestHint();
    expect(session.hinted).toBe(false);
    // A move overtakes the answer: no hint was seen.
    session.reveal(2);
    hints[0]!.resolve([2, 6]);
    await settle();
    expect(session.hinted).toBe(false);

    session.requestHint();
    hints[1]!.resolve([6]);
    await settle();
    expect(session.hint).toBe(6);
    expect(session.hinted).toBe(true);
    // It stays marked when the hint is gone.
    session.toggleFlag(7);
    session.setSafety(40);
    expect(session.hint).toBeNull();
    expect(session.hinted).toBe(true);

    session.newGame();
    expect(session.hinted).toBe(false);
  });

  it('is not marked by a hint that found no tile', async () => {
    const { session } = setup(TWO_MINES);
    session.reveal(7);
    await settle();
    // Tiles 0 and 2 are flagged mines; flag the safe one too.
    session.toggleFlag(1);
    session.requestHint();
    await settle();
    expect(session.hint).toBeNull();
    expect(session.hinted).toBe(false);
  });

  it('counts the hints shown in a game, asking again included', async () => {
    const { session, storage } = setup(TIED);
    expect(session.hints).toBe(0);
    // Before the first move: a corner, at once.
    session.requestHint();
    expect(session.hints).toBe(1);
    session.reveal(0);
    await settle();
    session.requestHint();
    await settle();
    expect(session.hint).not.toBeNull();
    expect(session.hints).toBe(2);
    // Asking again in the same position picks again: another hint.
    session.requestHint();
    session.requestHint();
    expect(session.hints).toBe(4);

    session.reveal(session.hint!);
    await settle();
    while (session.outcome === null) {
      session.autoMove();
      await settle();
    }
    // The solver's own play asks for its hints the same way.
    expect(session.outcome.hints).toBeGreaterThanOrEqual(4);
    expect(session.outcome.hints).toBe(session.hints);
    // The number is the result's alone: nothing of it is stored.
    for (const key of [RESULTS_STORAGE_KEY, BEST_TIMES_STORAGE_KEY]) {
      expect(storage.getItem(key) ?? '').not.toMatch(/hints/);
    }

    session.newGame();
    expect(session.hints).toBe(0);
    expect(session.hinted).toBe(false);
  });

  it('does not count a hint that was only asked for, or found no tile', async () => {
    const { hints, client } = manualClient();
    const { session } = setup(TIED, client);
    session.reveal(0);
    session.requestHint();
    // Asked again while the first is on its way: still one question.
    session.requestHint();
    expect(hints).toHaveLength(1);
    expect(session.hints).toBe(0);
    session.reveal(2);
    hints[0]!.resolve([2, 6]);
    await settle();
    expect(session.hints).toBe(0);
  });

  it('gives hints with hints only, and shows nothing else of the solver', async () => {
    const { calls, client } = manualClient();
    const { session } = setup(TWO_MINES, client, { assist: 'hints' });
    session.reveal(7);
    // The tiles show no figure, so the chances behind one are not asked for.
    expect(calls[0]!.progress).toBe(false);
    calls[0]!.resolve(solve(calls[0]!.view));
    await settle();
    expect(session.solver?.mines).toEqual([0, 2]);
    expect(session.view.cells[0]).toBe(CLOSED);
    expect(session.minesRemaining).toBe(2);
    expect(session.progress).toBeNull();
  });

  it('keeps the times and the games of games with a hint apart', async () => {
    const { session, advance, storage } = setup(TWO_MINES);
    const play = async (ms: number, hint: boolean, last = 1) => {
      session.newGame();
      session.reveal(7);
      await settle();
      if (hint) {
        session.requestHint();
        await settle();
      }
      advance(ms);
      // The mines were flagged for the player; a flagged tile does not open.
      if (session.view.cells[last] === FLAGGED) session.toggleFlag(last);
      session.reveal(last);
      return session.outcome;
    };
    expect(await play(30_000, false)).toMatchObject({
      hinted: false,
      bestMs: 30_000,
      isNewBest: true,
      tally: { won: 1, lost: 0 },
    });
    // Faster games with a hint leave that time standing.
    expect(await play(10_000, true)).toMatchObject({
      hinted: true,
      bestMs: 10_000,
      isNewBest: true,
      tally: { won: 1, lost: 0 },
    });
    expect(await play(5000, true, 0)).toMatchObject({
      status: 'lost',
      hinted: true,
      bestMs: 10_000,
      tally: { won: 1, lost: 1 },
    });
    expect(await play(40_000, false)).toMatchObject({
      hinted: false,
      bestMs: 30_000,
      isNewBest: false,
      tally: { won: 2, lost: 0 },
    });

    expect(getBestTime('3x3x2', storage)).toBe(30_000);
    expect(getBestTime('3x3x2+hint', storage)).toBe(10_000);
    expect(getTally('3x3x2', storage)).toEqual({ won: 2, lost: 0 });
    expect(getTally('3x3x2+hint', storage)).toEqual({ won: 1, lost: 1 });
  });

  it('keeps them apart at every level of help', async () => {
    const { session, storage } = setup(TWO_MINES, instantClient, {
      assist: 'hints',
    });
    session.reveal(7);
    await settle();
    session.requestHint();
    await settle();
    session.reveal(1);
    expect(session.outcome).toMatchObject({ assist: 'hints', hinted: true });
    expect(getBestTime('3x3x2:hints+hint', storage)).not.toBeNull();
    expect(getBestTime('3x3x2:hints', storage)).toBeNull();
    expect(getTally('3x3x2:hints+hint', storage)).toEqual({
      won: 1,
      lost: 0,
    });
  });

  it('counts a hint before the first move, and the help it was shown at', () => {
    const { session } = setup(TWO_MINES, instantClient, { assist: 'hints' });
    session.requestHint();
    expect(session.hint).not.toBeNull();
    expect(session.hinted).toBe(true);
    // No longer free to lower: a hint is help, and it has been shown.
    session.setAssist('off');
    expect(session.hint).toBeNull();
    expect(session.assistUsed).toBe('hints');
    session.setAssist('full');
    expect(session.assistUsed).toBe('full');

    session.reveal(7);
    session.reveal(1);
    expect(session.outcome).toMatchObject({
      assist: 'full',
      hinted: true,
      hints: 1,
    });
  });

  it('resets the time and the games of games like the finished one only', async () => {
    const { session, storage } = setup(TWO_MINES);
    recordTime('3x3x2', 50_000, storage);
    recordResult('3x3x2', true, storage);
    session.reveal(7);
    await settle();
    session.requestHint();
    await settle();
    session.reveal(1);
    expect(session.outcome).toMatchObject({ hinted: true, isNewBest: true });

    // A new game has begun to be set up, which changes nothing of this.
    session.resetBestTime();
    session.resetTally();
    expect(session.outcome).toMatchObject({
      bestMs: null,
      tally: { won: 0, lost: 0 },
    });
    expect(getBestTime('3x3x2+hint', storage)).toBeNull();
    expect(getTally('3x3x2+hint', storage)).toEqual({ won: 0, lost: 0 });
    expect(getBestTime('3x3x2', storage)).toBe(50_000);
    expect(getTally('3x3x2', storage)).toEqual({ won: 1, lost: 0 });
  });
});

describe('GameSession solver help', () => {
  it('starts with full help when nothing is remembered', () => {
    const { session } = setup(TWO_MINES);
    expect(session.assist).toBe('full');
    expect(session.assistUsed).toBe('full');
  });

  it('starts at the remembered level and remembers a new one', () => {
    const storage = memoryStorage();
    storage.setItem(ASSIST_STORAGE_KEY, 'hints');
    const session = new GameSession({
      solverClient: instantClient,
      storage,
      createGame: () => gameFromLayout(TWO_MINES),
    });
    expect(session.assist).toBe('hints');

    session.setAssist('off');
    expect(storage.getItem(ASSIST_STORAGE_KEY)).toBe('off');
    session.dispose();
  });

  it('takes the level it is given over the remembered one', () => {
    const storage = memoryStorage();
    storage.setItem(ASSIST_STORAGE_KEY, 'hints');
    const session = new GameSession({
      assist: 'off',
      solverClient: instantClient,
      storage,
      createGame: () => gameFromLayout(TWO_MINES),
    });
    expect(session.assist).toBe('off');
    session.dispose();
  });

  it('still solves with help off, but flags nothing and gives no hints', async () => {
    const { session } = setup(TWO_MINES);
    session.setAssist('off');
    session.reveal(7);
    await settle();
    expect(session.solver?.mines).toEqual([0, 2]);
    expect(session.view.cells[0]).toBe(CLOSED);
    session.requestHint();
    await settle();
    expect(session.hint).toBeNull();
  });

  it('drops a standing hint when help is switched off', async () => {
    const { session } = setup(TWO_MINES);
    session.setAssist('hints');
    session.reveal(7);
    await settle();
    session.requestHint();
    await settle();
    expect(session.hint).toBe(1);
    session.setAssist('off');
    expect(session.hint).toBeNull();
  });

  it('drops a hint on its way when help is switched off', async () => {
    const { hints, client } = manualClient();
    const { session } = setup(TWO_MINES, client);
    session.reveal(7);
    session.requestHint();
    session.setAssist('off');
    hints[0]!.resolve([1]);
    await settle();
    expect(session.hint).toBeNull();
  });

  it('drops a standing hint when the level changes: each has a rule of its own', async () => {
    const { session } = setup(TWO_MINES, instantClient, { assist: 'hints' });
    session.reveal(7);
    await settle();
    session.requestHint();
    await settle();
    expect(session.hint).toBe(1);
    // The same level again changes nothing.
    session.setAssist('hints');
    expect(session.hint).toBe(1);
    session.setAssist('chances');
    expect(session.hint).toBeNull();
    // The game still had a hint.
    expect(session.hinted).toBe(true);
    session.requestHint();
    await settle();
    expect(session.hint).toBe(1);
    session.setAssist('full');
    expect(session.hint).toBeNull();
  });

  it('asks for a hint by the rule of the level that is on', async () => {
    const { calls, hints, client } = manualClient();
    // The player's own weight is for the level that shows the risk.
    const { session } = setup(TIED, client, { assist: 'hints', safety: 40 });
    session.reveal(0);
    calls[0]!.resolve(solve(calls[0]!.view));
    await settle();

    // With nothing on the tiles: the best move known, at the weight that
    // wins the most games.
    session.requestHint();
    expect(hints[0]!.safety).toBe(90);

    // Where the tiles show the chance of a mine: by that chance alone.
    session.setAssist('chances');
    session.requestHint();
    expect(hints[1]!.safety).toBeNull();

    // Where they show the risk: by the player's weight.
    session.setAssist('full');
    session.requestHint();
    expect(hints[2]!.safety).toBe(40);
  });

  it('hints at a least likely mine where the tiles show the chance of a mine', async () => {
    // Above the endgame search's limit.
    const wide = ['.......', '.*..*..', '...*...', '.*....*', '..*....'];
    const { session } = setup(wide, instantClient, { assist: 'chances' });
    session.reveal(0);
    await settle();
    expect(session.solver?.safe).toEqual([]);
    session.requestHint();
    await settle();
    expect(safestTiles(session.view, session.solver)).toContain(session.hint);
    expect(chanceHintTiles(session.view, session.solver)).toContain(
      session.hint,
    );
  });

  it('weighs the figures at full help only, and not at full safety', () => {
    const weighs = (options: SessionOptions): boolean =>
      setup(TIED, instantClient, options).session.weighs;
    expect(weighs({})).toBe(true);
    expect(weighs({ safety: 100 })).toBe(false);
    expect(weighs({ assist: 'chances' })).toBe(false);
    expect(weighs({ assist: 'chances', safety: 0 })).toBe(false);
    expect(weighs({ assist: 'hints' })).toBe(false);
    expect(weighs({ assist: 'off' })).toBe(false);
  });

  it('flags the proven mines as soon as full help is switched on', async () => {
    const { session } = setup(TWO_MINES);
    session.setAssist('hints');
    session.reveal(7);
    await settle();
    expect(session.minesRemaining).toBe(2);

    session.setAssist('full');
    expect(session.view.cells[0]).toBe(FLAGGED);
    expect(session.view.cells[2]).toBe(FLAGGED);
    expect(session.minesRemaining).toBe(0);
  });

  it('keeps a best time for each level', () => {
    const { session, advance, storage } = setup(TWO_MINES);
    const win = (ms: number) => {
      session.newGame();
      session.reveal(7);
      advance(ms);
      session.reveal(1);
      return session.outcome;
    };

    session.setAssist('off');
    expect(win(20_000)).toMatchObject({
      assist: 'off',
      bestMs: 20_000,
      isNewBest: true,
    });

    // Slower, but the first at its own level.
    session.setAssist('full');
    expect(win(30_000)).toMatchObject({
      assist: 'full',
      hinted: false,
      bestMs: 30_000,
      isNewBest: true,
    });

    session.setAssist('off');
    expect(win(25_000)).toMatchObject({
      assist: 'off',
      bestMs: 20_000,
      isNewBest: false,
    });

    expect(getBestTime('3x3x2:off', storage)).toBe(20_000);
    expect(getBestTime('3x3x2', storage)).toBe(30_000);
    expect(getBestTime('3x3x2:hints', storage)).toBeNull();

    // The chances of a mine on the tiles are a level of their own.
    session.setAssist('chances');
    expect(win(10_000)).toMatchObject({
      assist: 'chances',
      bestMs: 10_000,
      isNewBest: true,
    });
    expect(getBestTime('3x3x2:chances', storage)).toBe(10_000);
    expect(getBestTime('3x3x2', storage)).toBe(30_000);
  });

  it('counts a game under the most help it has had', () => {
    const { session } = setup(TWO_MINES);
    session.setAssist('off');
    session.reveal(7);
    session.setAssist('hints');
    session.setAssist('off');
    expect(session.assist).toBe('off');
    expect(session.assistUsed).toBe('hints');
    session.reveal(1);
    expect(session.outcome).toMatchObject({
      status: 'won',
      assist: 'hints',
    });
  });

  it('lets the level be lowered freely before the first move', () => {
    const { session } = setup(TWO_MINES);
    session.setAssist('off');
    expect(session.assistUsed).toBe('off');
    session.reveal(7);
    session.reveal(1);
    expect(session.outcome?.assist).toBe('off');
  });

  it('starts each new game at the level that is on', () => {
    const { session } = setup(TWO_MINES);
    session.reveal(7);
    session.setAssist('off');
    expect(session.assistUsed).toBe('full');
    session.newGame();
    expect(session.assistUsed).toBe('off');
  });

  it('does not change a finished game by changing the level', () => {
    const { session } = setup(TWO_MINES);
    session.setAssist('off');
    session.reveal(7);
    session.reveal(1);
    session.setAssist('full');
    expect(session.outcome?.assist).toBe('off');
    expect(session.assistUsed).toBe('off');
  });

  it("resets the best time of the finished game's level only", () => {
    const { session, storage } = setup(TWO_MINES);
    recordTime('3x3x2', 50_000, storage);
    session.setAssist('off');
    session.reveal(7);
    session.reveal(1);
    session.setAssist('full');

    session.resetBestTime();
    expect(session.outcome).toMatchObject({ bestMs: null, isNewBest: false });
    expect(getBestTime('3x3x2:off', storage)).toBeNull();
    expect(getBestTime('3x3x2', storage)).toBe(50_000);
  });

  it('reports a loss with the best time of its own level', () => {
    const { session, storage } = setup(TWO_MINES);
    recordTime('3x3x2', 9000, storage);
    recordTime('3x3x2:hints', 15_000, storage);
    session.setAssist('hints');
    session.reveal(7);
    session.reveal(0);
    expect(session.outcome).toMatchObject({
      status: 'lost',
      assist: 'hints',
      bestMs: 15_000,
    });
  });
});

/** A session on real boards of the size asked for. */
function onBoards(options: SessionOptions = {}) {
  const storage = memoryStorage();
  const screen = { landscape: true };
  const session = new GameSession({
    solverClient: instantClient,
    storage,
    createGame: (config, start) => createGame(config, 1, start),
    landscape: () => screen.landscape,
    ...options,
  });
  const stored = (): unknown =>
    JSON.parse((options.storage ?? storage).getItem(BOARD_STORAGE_KEY)!);
  return { session, storage, screen, stored };
}

describe('GameSession board', () => {
  it('starts on the easy board when nothing is remembered', () => {
    const { session, storage } = onBoards();
    expect(session.mode).toBe('easy');
    expect(session.config).toEqual({ rows: 9, cols: 9, mines: 10 });
    // Nothing is written until the player chooses.
    expect(storage.getItem(BOARD_STORAGE_KEY)).toBeNull();
  });

  it('starts a preset and remembers it', () => {
    const { session, storage, stored } = onBoards();
    session.playPreset('normal');
    expect(session.mode).toBe('normal');
    expect(session.config).toEqual({ rows: 16, cols: 16, mines: 40 });
    expect(session.status).toBe('ready');
    expect(stored()).toEqual({ mode: 'normal' });

    const next = onBoards({ storage }).session;
    expect(next.mode).toBe('normal');
    expect(next.config).toEqual({ rows: 16, cols: 16, mines: 40 });
    expect(next.status).toBe('ready');
  });

  it('lays the difficult board along the longer side of the screen, also when it is remembered', () => {
    const { session, storage, screen } = onBoards();
    session.playPreset('difficult');
    expect(session.config).toEqual({ rows: 16, cols: 30, mines: 99 });
    screen.landscape = false;
    session.playPreset('difficult');
    expect(session.config).toEqual({ rows: 30, cols: 16, mines: 99 });

    const wide = onBoards({ storage, landscape: () => true }).session;
    expect(wide.mode).toBe('difficult');
    expect(wide.config).toEqual({ rows: 16, cols: 30, mines: 99 });
    const tall = onBoards({ storage, landscape: () => false }).session;
    expect(tall.config).toEqual({ rows: 30, cols: 16, mines: 99 });
  });

  it('makes the board in play custom without starting over, and remembers that', () => {
    const { session, storage, stored } = onBoards();
    session.reveal(40);
    const game = session.game;
    session.chooseCustom();
    expect(session.mode).toBe('custom');
    expect(session.game).toBe(game);
    expect(stored()).toEqual({ mode: 'custom', rows: 9, cols: 9, mines: 10 });

    // Custom still, though the size is that of the easy board.
    const next = onBoards({ storage }).session;
    expect(next.mode).toBe('custom');
    expect(next.config).toEqual({ rows: 9, cols: 9, mines: 10 });
  });

  it('starts a custom board within the limits and remembers it', () => {
    const { session, storage, stored } = onBoards();
    session.playCustom({ rows: 5, cols: 12, mines: 500 });
    expect(session.mode).toBe('custom');
    expect(session.config).toEqual({ rows: 5, cols: 12, mines: 59 });
    expect(stored()).toEqual({ mode: 'custom', rows: 5, cols: 12, mines: 59 });

    session.playCustom({ rows: 5, cols: 12, mines: 7 });
    const next = onBoards({ storage }).session;
    expect(next.mode).toBe('custom');
    expect(next.config).toEqual({ rows: 5, cols: 12, mines: 7 });
  });

  it('keeps the board and what is remembered when a game is played again', () => {
    const { session, stored } = onBoards();
    session.playPreset('normal');
    session.reveal(0);
    session.newGame();
    expect(session.mode).toBe('normal');
    expect(session.config).toEqual({ rows: 16, cols: 16, mines: 40 });
    expect(stored()).toEqual({ mode: 'normal' });
  });

  it('remembers the board and nothing of the game on it', () => {
    const { session, storage } = onBoards();
    session.playPreset('normal');
    session.reveal(0);
    session.toggleFlag(255);
    expect(session.status).toBe('playing');

    const next = onBoards({ storage }).session;
    expect(next.status).toBe('ready');
    expect([...next.view.cells].every((cell) => cell === CLOSED)).toBe(true);
    expect(next.elapsedMs).toBe(0);
  });

  it('takes the board it is given over the remembered one', () => {
    const storage = memoryStorage();
    storage.setItem(BOARD_STORAGE_KEY, '{"mode":"normal"}');
    const custom = onBoards({
      storage,
      config: { rows: 5, cols: 6, mines: 4 },
    }).session;
    expect(custom.mode).toBe('custom');
    expect(custom.config).toEqual({ rows: 5, cols: 6, mines: 4 });
    const preset = onBoards({
      storage,
      config: { rows: 30, cols: 16, mines: 99 },
    }).session;
    expect(preset.mode).toBe('difficult');
    expect(preset.config).toEqual({ rows: 30, cols: 16, mines: 99 });
  });
});

describe('GameSession first click', () => {
  it('protects the first tile alone until the player chooses otherwise', () => {
    const { session, storage } = onBoards();
    expect(session.start).toBe('tile');
    expect(session.game.start).toBe('tile');
    // Nothing is written until the player chooses.
    expect(storage.getItem(START_STORAGE_KEY)).toBeNull();
  });

  it('starts a new game under the rule chosen, and remembers it', () => {
    const { session, storage } = onBoards();
    session.reveal(40);
    expect(session.status).toBe('playing');
    session.setStart('area');
    expect(session.start).toBe('area');
    expect(session.status).toBe('ready');
    expect(session.game.start).toBe('area');
    expect(session.config).toEqual({ rows: 9, cols: 9, mines: 10 });
    expect(session.mode).toBe('easy');
    expect(storage.getItem(START_STORAGE_KEY)).toBe('area');

    // The first click is a zero now, wherever it lands.
    session.reveal(40);
    expect(session.view.cells[40]).toBe(0);
    expect(session.game.openCount).toBeGreaterThanOrEqual(9);

    const next = onBoards({ storage }).session;
    expect(next.start).toBe('area');
    expect(next.game.start).toBe('area');
    session.newGame();
    expect(session.game.start).toBe('area');
    session.playPreset('normal');
    expect(session.game.start).toBe('area');
  });

  it('leaves the game alone when the rule chosen is the one in force', () => {
    const { session, storage } = onBoards();
    session.reveal(40);
    const game = session.game;
    session.setStart('tile');
    expect(session.game).toBe(game);
    expect(storage.getItem(START_STORAGE_KEY)).toBeNull();
  });

  it('takes the rule it is given over the remembered one, and the default over nonsense', () => {
    const storage = memoryStorage();
    storage.setItem(START_STORAGE_KEY, 'area');
    expect(onBoards({ storage, start: 'tile' }).session.start).toBe('tile');
    storage.setItem(START_STORAGE_KEY, 'everything');
    expect(onBoards({ storage }).session.start).toBe('tile');
  });

  it('holds a custom board to the mines the rule leaves room for', () => {
    const { session, storage, stored } = onBoards();
    session.playCustom({ rows: 5, cols: 6, mines: 29 });
    expect(session.config.mines).toBe(29);

    // Nine tiles stay clear, so 21 mines are the most that fit.
    session.setStart('area');
    expect(session.mode).toBe('custom');
    expect(session.config).toEqual({ rows: 5, cols: 6, mines: 21 });
    expect(stored()).toEqual({ mode: 'custom', rows: 5, cols: 6, mines: 21 });
    session.playCustom({ rows: 5, cols: 6, mines: 29 });
    expect(session.config.mines).toBe(21);
    // And a board too small for a mine beside the area grows.
    session.playCustom({ rows: 2, cols: 3, mines: 1 });
    expect(session.config).toEqual({ rows: 4, cols: 4, mines: 1 });

    // What was taken off does not come back with the first rule.
    session.playCustom({ rows: 5, cols: 6, mines: 21 });
    session.setStart('tile');
    expect(session.config).toEqual({ rows: 5, cols: 6, mines: 21 });
    session.playCustom({ rows: 5, cols: 6, mines: 29 });
    expect(session.config.mines).toBe(29);
    session.playCustom({ rows: 2, cols: 3, mines: 1 });
    expect(session.config).toEqual({ rows: 2, cols: 3, mines: 1 });

    // A remembered board is held to the remembered rule.
    session.playCustom({ rows: 5, cols: 6, mines: 29 });
    storage.setItem(START_STORAGE_KEY, 'area');
    expect(onBoards({ storage }).session.config.mines).toBe(21);
  });

  it('keeps the times and the games of each rule apart', () => {
    const { session, storage, advance } = setup(TWO_MINES);
    const play = (last: number, ms: number) => {
      session.newGame();
      session.reveal(7);
      advance(ms);
      // A proven mine is flagged, and a flagged tile does not open.
      if (session.view.cells[last] === FLAGGED) session.toggleFlag(last);
      session.reveal(last);
      return session.outcome!;
    };
    expect(play(1, 5000)).toMatchObject({
      bestMs: 5000,
      tally: { won: 1, lost: 0 },
    });

    session.setStart('area');
    expect(session.outcome).toBeNull();
    expect(play(0, 1000)).toMatchObject({
      status: 'lost',
      bestMs: null,
      tally: { won: 0, lost: 1 },
    });
    expect(play(1, 9000)).toMatchObject({
      bestMs: 9000,
      isNewBest: true,
      tally: { won: 1, lost: 1 },
    });
    expect(getBestTime('3x3x2', storage)).toBe(5000);
    expect(getBestTime('3x3x2+area', storage)).toBe(9000);
    expect(getTally('3x3x2', storage)).toEqual({ won: 1, lost: 0 });
    expect(getTally('3x3x2+area', storage)).toEqual({ won: 1, lost: 1 });

    // With a hint, under the same rule: another count again.
    session.newGame();
    session.reveal(7);
    session.requestHint();
    return settle().then(() => {
      session.reveal(1);
      expect(session.outcome).toMatchObject({
        hinted: true,
        tally: { won: 1, lost: 0 },
      });
      expect(getTally('3x3x2+hint+area', storage)).toEqual({ won: 1, lost: 0 });

      // Resetting forgets the records of the rule in force alone.
      session.resetBestTime();
      session.resetTally();
      expect(getTally('3x3x2+hint+area', storage)).toEqual({ won: 0, lost: 0 });
      expect(getTally('3x3x2+area', storage)).toEqual({ won: 1, lost: 1 });
      expect(getTally('3x3x2', storage)).toEqual({ won: 1, lost: 0 });
      expect(getBestTime('3x3x2', storage)).toBe(5000);
    });
  });
});

describe('GameSession safety against progress', () => {
  it('starts at 90 when nothing is remembered', () => {
    expect(setup(TIED).session.safety).toBe(90);
  });

  it('starts at the remembered weight and remembers a new one', () => {
    const storage = memoryStorage();
    storage.setItem(SAFETY_STORAGE_KEY, '75');
    const { session } = setup(TIED, instantClient, { storage });
    expect(session.safety).toBe(75);

    session.setSafety(60);
    expect(session.safety).toBe(60);
    expect(storage.getItem(SAFETY_STORAGE_KEY)).toBe('60');
  });

  it('takes the weight it is given over the remembered one, to the nearest step', () => {
    const storage = memoryStorage();
    storage.setItem(SAFETY_STORAGE_KEY, '75');
    const { session } = setup(TIED, instantClient, { storage, safety: 72 });
    expect(session.safety).toBe(70);
    session.setSafety(140);
    expect(session.safety).toBe(100);
    session.setSafety(-3);
    expect(session.safety).toBe(0);
  });

  it('asks for the progress chances with each solve, and holds them beside the answer', async () => {
    const { calls, client } = manualClient();
    const { session } = setup(TIED, client);
    session.reveal(0);
    expect(calls[0]!.progress).toBe(true);
    expect(session.progress).toBeNull();

    const result = solve(calls[0]!.view);
    const chances = progressChances(calls[0]!.view, result)!;
    calls[0]!.resolve(result, chances);
    await settle();
    expect(session.solver).toBe(result);
    expect(session.progress).toBe(chances);
    // Tiles 2 and 6 always prove another tile safe; the corners never do.
    expect(session.progress![2]).toBeCloseTo(0.75, 12);
    expect(session.progress![3]).toBe(0);
  });

  it('has none when a tile is proven safe', async () => {
    const { session } = setup(TWO_MINES);
    session.reveal(7);
    await settle();
    expect(session.solver?.safe).toEqual([1]);
    expect(session.progress).toBeNull();
  });

  it('does not ask for them at full safety, nor with help off, nor where the tiles show the chance of a mine', () => {
    const full = manualClient();
    setup(TIED, full.client, { safety: 100 }).session.reveal(0);
    expect(full.calls[0]!.progress).toBe(false);

    const chances = manualClient();
    setup(TIED, chances.client, { assist: 'chances' }).session.reveal(0);
    expect(chances.calls[0]!.progress).toBe(false);

    const off = manualClient();
    setup(TIED, off.client, { assist: 'off' }).session.reveal(0);
    expect(off.calls[0]!.progress).toBe(false);
  });

  it('forgets them with a new game', async () => {
    const { session } = setup(TIED);
    session.reveal(0);
    await settle();
    expect(session.progress).not.toBeNull();
    session.newGame();
    expect(session.progress).toBeNull();
  });

  it('solves the position again when safety comes off 100', async () => {
    const { calls, client } = manualClient();
    const { session } = setup(TIED, client, { safety: 100 });
    // Before the first move there is nothing to solve.
    session.setSafety(95);
    session.setSafety(100);
    expect(calls).toHaveLength(0);

    session.reveal(0);
    const result = solve(calls[0]!.view);
    calls[0]!.resolve(result);
    await settle();
    expect(session.solving).toBe(false);

    session.setSafety(90);
    expect(calls).toHaveLength(2);
    expect(calls[1]).toMatchObject({ view: calls[0]!.view, progress: true });
    expect(session.solving).toBe(true);
    // Until the answer, the tiles keep what they had.
    expect(session.solver).toBe(result);
    expect(session.progress).toBeNull();

    const chances = progressChances(calls[1]!.view, result)!;
    calls[1]!.resolve(solve(calls[1]!.view), chances);
    await settle();
    expect(session.solving).toBe(false);
    expect(session.progress).toBe(chances);

    // They are there now, whatever the weight.
    session.setSafety(50);
    session.setSafety(100);
    session.setSafety(80);
    expect(calls).toHaveLength(2);
    expect(session.progress).toBe(chances);
  });

  it('solves the position again when full help is switched on', async () => {
    const { calls, client } = manualClient();
    const { session } = setup(TIED, client, { assist: 'off' });
    session.reveal(0);
    calls[0]!.resolve(solve(calls[0]!.view));
    await settle();

    // With hints only the tiles show no figure, and with the chances of a
    // mine a figure that needs nothing more: nothing to work out.
    session.setAssist('hints');
    session.setAssist('chances');
    expect(calls).toHaveLength(1);
    session.setAssist('full');
    expect(calls).toHaveLength(2);
    expect(calls[1]!.progress).toBe(true);
    session.setAssist('hints');
    session.setAssist('full');
    expect(calls).toHaveLength(2);
  });

  it('does not solve a finished game again', async () => {
    const { calls, client } = manualClient();
    const { session } = setup(ONE_CLICK, client, { safety: 100 });
    session.reveal(8);
    expect(session.status).toBe('won');
    session.setSafety(90);
    expect(calls).toHaveLength(0);
  });

  it('leaves off a flag the player removed when it solves again', async () => {
    const { session } = setup(TWO_MINES, instantClient, { safety: 100 });
    session.reveal(7);
    await settle();
    expect(session.view.cells[0]).toBe(FLAGGED);
    session.toggleFlag(0);

    session.setSafety(90);
    await settle();
    expect(session.view.cells[0]).toBe(CLOSED);
    expect(session.view.cells[2]).toBe(FLAGGED);
  });

  it('flags with the second answer when it overtook the first', async () => {
    const { calls, client } = manualClient();
    const { session } = setup(TWO_MINES, client, { safety: 100 });
    session.reveal(7);
    session.setSafety(90);
    expect(calls).toHaveLength(2);

    // The first answer is out of date and changes nothing.
    calls[0]!.resolve(solve(calls[0]!.view));
    await settle();
    expect(session.solver).toBeNull();
    expect(session.view.cells[0]).toBe(CLOSED);

    calls[1]!.resolve(solve(calls[1]!.view));
    await settle();
    expect(session.view.cells[0]).toBe(FLAGGED);
    expect(session.view.cells[2]).toBe(FLAGGED);
  });

  it('asks for hints by the weight that is set', async () => {
    const { calls, hints, client } = manualClient();
    const { session } = setup(TIED, client);
    session.reveal(0);
    calls[0]!.resolve(solve(calls[0]!.view));
    await settle();
    session.requestHint();
    expect(hints[0]!.safety).toBe(90);
    hints[0]!.resolve([2, 6]);
    await settle();
    expect(session.hint).toBe(2);

    // The hint showing was chosen by the old weight, and so were its tiles.
    session.setSafety(40);
    expect(session.hint).toBeNull();
    session.requestHint();
    expect(hints).toHaveLength(2);
    expect(hints[1]!.safety).toBe(40);
  });

  it('keeps a hint when the weight changes at a level that does not go by it', async () => {
    for (const assist of ['hints', 'chances'] as const) {
      const { session } = setup(TIED, instantClient, { assist });
      session.reveal(0);
      await settle();
      session.requestHint();
      await settle();
      const { hint } = session;
      expect(hint).not.toBeNull();
      session.setSafety(40);
      expect(session.safety).toBe(40);
      expect(session.hint).toBe(hint);
    }
  });

  it('drops a hint on its way when the weight changes', async () => {
    const { hints, client } = manualClient();
    const { session } = setup(TIED, client);
    session.reveal(0);
    session.requestHint();
    session.setSafety(40);
    hints[0]!.resolve([2, 6]);
    await settle();
    expect(session.hint).toBeNull();
  });

  it('does nothing when the weight stays what it was', async () => {
    const { calls, client } = manualClient();
    const { session, storage } = setup(TIED, client);
    session.reveal(0);
    calls[0]!.resolve(solve(calls[0]!.view));
    await settle();
    session.requestHint();
    session.setSafety(90);
    // To the nearest step: still 90.
    session.setSafety(91);
    expect(storage.getItem(SAFETY_STORAGE_KEY)).toBeNull();
    expect(calls).toHaveLength(1);
  });

  it('gives the hint of the weight: the tile that tells more, or the safer one', async () => {
    // Above the endgame search's limit, so that the weights decide.
    const wide = ['.......', '.*..*..', '...*...', '.*....*', '..*....'];
    const hintAt = async (safety: number): Promise<number | null> => {
      const { session } = setup(wide, instantClient, { safety });
      session.reveal(0);
      await settle();
      expect(session.solver?.safe).toEqual([]);
      session.requestHint();
      await settle();
      const tiles = hintTiles(session.view, session.solver, safety);
      expect(tiles).toContain(session.hint);
      return session.hint;
    };
    expect(await hintAt(100)).not.toBeNull();
    expect(await hintAt(0)).not.toBeNull();
  });
});

describe('GameSession theme', () => {
  it('follows the device when nothing is remembered', () => {
    expect(setup(TIED).session.theme).toBe('system');
  });

  it('starts at the remembered theme and remembers a new one', () => {
    const storage = memoryStorage();
    storage.setItem(THEME_STORAGE_KEY, 'dark');
    const { session } = setup(TIED, instantClient, { storage });
    expect(session.theme).toBe('dark');

    session.setTheme('light');
    expect(session.theme).toBe('light');
    expect(storage.getItem(THEME_STORAGE_KEY)).toBe('light');
  });

  it('leaves the game alone', () => {
    const { session } = setup(TIED);
    session.reveal(0);
    const { game, elapsedMs } = session;
    session.setTheme('dark');
    expect(session.game).toBe(game);
    expect(session.elapsedMs).toBe(elapsedMs);
    expect(session.outcome).toBeNull();
  });
});

describe('GameSession games won and lost', () => {
  it('counts every game that ends, and none that is given up', () => {
    const { session, storage } = setup(TWO_MINES);
    const play = (last: number) => {
      session.newGame();
      session.reveal(7);
      session.reveal(last);
      return session.outcome?.tally;
    };
    expect(play(1)).toEqual({ won: 1, lost: 0 });
    expect(play(0)).toEqual({ won: 1, lost: 1 });
    expect(play(0)).toEqual({ won: 1, lost: 2 });

    // A game left for a new one has no result.
    session.newGame();
    session.reveal(7);
    session.newGame();
    expect(getTally('3x3x2', storage)).toEqual({ won: 1, lost: 2 });
    expect(play(1)).toEqual({ won: 2, lost: 2 });
  });

  it('goes on from the games of earlier visits', () => {
    const { session, storage } = setup(TWO_MINES);
    recordResult('3x3x2', true, storage);
    recordResult('3x3x2', false, storage);
    session.reveal(7);
    session.reveal(1);
    expect(session.outcome?.tally).toEqual({ won: 2, lost: 1 });
  });

  it('counts a game lost at the time limit as lost', () => {
    const { session, advance } = setup(UNCERTAIN);
    session.reveal(1);
    advance(TIME_LIMIT_MS);
    expect(session.outcome).toMatchObject({
      status: 'lost',
      tally: { won: 0, lost: 1 },
    });
  });

  it('counts each board and each level of help apart', () => {
    const { session, storage } = setup(TWO_MINES);
    const play = (last: number) => {
      session.newGame();
      session.reveal(7);
      session.reveal(last);
      return session.outcome?.tally;
    };
    session.setAssist('off');
    expect(play(0)).toEqual({ won: 0, lost: 1 });
    session.setAssist('full');
    expect(play(1)).toEqual({ won: 1, lost: 0 });
    session.setAssist('off');
    expect(play(1)).toEqual({ won: 1, lost: 1 });

    expect(getTally('3x3x2:off', storage)).toEqual({ won: 1, lost: 1 });
    expect(getTally('3x3x2', storage)).toEqual({ won: 1, lost: 0 });
    expect(getTally('9x9x10', storage)).toEqual({ won: 0, lost: 0 });
  });

  it('counts a game under the most help that was on during it', () => {
    const { session, storage } = setup(TWO_MINES);
    session.setAssist('off');
    session.reveal(7);
    session.setAssist('hints');
    session.setAssist('off');
    session.reveal(0);
    expect(session.outcome).toMatchObject({
      assist: 'hints',
      tally: { won: 0, lost: 1 },
    });
    expect(getTally('3x3x2:hints', storage)).toEqual({
      won: 0,
      lost: 1,
    });
    expect(getTally('3x3x2:off', storage)).toEqual({ won: 0, lost: 0 });
  });

  it('forgets the games of one board and level only', () => {
    const { session, storage } = setup(TWO_MINES);
    recordResult('9x9x10', true, storage);
    recordResult('3x3x2:off', false, storage);
    session.reveal(7);
    session.reveal(1);
    expect(session.outcome?.tally).toEqual({ won: 1, lost: 0 });

    session.resetTally();
    expect(session.outcome).toMatchObject({
      status: 'won',
      tally: { won: 0, lost: 0 },
    });
    expect(getTally('3x3x2', storage)).toEqual({ won: 0, lost: 0 });
    expect(getTally('9x9x10', storage)).toEqual({ won: 1, lost: 0 });
    expect(getTally('3x3x2:off', storage)).toEqual({ won: 0, lost: 1 });
    // The best time is another matter.
    expect(session.outcome?.bestMs).not.toBeNull();
    expect(getBestTime('3x3x2', storage)).not.toBeNull();
  });

  it('forgets every record at once, and keeps the settings and the game', () => {
    const { session, storage } = setup(TWO_MINES);
    session.setAssist('hints');
    session.setSafety(70);
    session.setTheme('dark');
    session.setAssist('full');
    recordResult('9x9x10', true, storage);
    recordResult('16x16x40:off+hint+area', false, storage);
    recordTime('9x9x10', 42_000, storage);
    recordTime('16x16x40:off+hint+area', 200_000, storage);
    storage.setItem('unrelated', 'keep me');
    const settings = [
      ASSIST_STORAGE_KEY,
      SAFETY_STORAGE_KEY,
      THEME_STORAGE_KEY,
    ].map((key) => storage.getItem(key));
    expect(settings).toEqual(['full', '70', 'dark']);

    // In the middle of a game: the game goes on.
    session.reveal(7);
    const view = session.view;
    session.resetRecords();
    expect(storage.getItem(RESULTS_STORAGE_KEY)).toBeNull();
    expect(storage.getItem(BEST_TIMES_STORAGE_KEY)).toBeNull();
    expect(getTally('9x9x10', storage)).toEqual({ won: 0, lost: 0 });
    expect(getBestTime('16x16x40:off+hint+area', storage)).toBeNull();
    expect(storage.getItem('unrelated')).toBe('keep me');
    expect(
      [ASSIST_STORAGE_KEY, SAFETY_STORAGE_KEY, THEME_STORAGE_KEY].map((key) =>
        storage.getItem(key),
      ),
    ).toEqual(settings);
    expect(session.status).toBe('playing');
    expect(session.view).toEqual(view);
    expect(session.outcome).toBeNull();

    // The game that then ends is the first on record.
    session.reveal(1);
    expect(session.outcome).toMatchObject({
      status: 'won',
      isNewBest: true,
      tally: { won: 1, lost: 0 },
    });

    // With a result showing, the result shows that nothing is left.
    recordResult('9x9x10', true, storage);
    session.resetRecords();
    expect(session.outcome).toMatchObject({
      status: 'won',
      bestMs: null,
      isNewBest: false,
      tally: { won: 0, lost: 0 },
    });
    expect(storage.getItem(RESULTS_STORAGE_KEY)).toBeNull();
    expect(storage.getItem(BEST_TIMES_STORAGE_KEY)).toBeNull();
  });

  it('forgets every record without storage too', () => {
    const { session } = setup(TWO_MINES, undefined, { storage: null });
    session.reveal(7);
    session.reveal(1);
    expect(() => session.resetRecords()).not.toThrow();
    expect(session.outcome).toMatchObject({ status: 'won', bestMs: null });
  });

  it('counts nothing without storage, and still plays', () => {
    const { session } = setup(TWO_MINES, undefined, { storage: null });
    session.reveal(7);
    session.reveal(1);
    expect(session.outcome?.tally).toEqual({ won: 1, lost: 0 });
    session.newGame();
    session.reveal(7);
    session.reveal(0);
    // Nothing was kept, so each game is the first.
    expect(session.outcome?.tally).toEqual({ won: 0, lost: 1 });
  });
});

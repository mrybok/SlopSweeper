// What the tests of `GameSession` share: fake solver clients, a clock the
// test moves by hand, small layouts and `setup`.
import { chanceHintTiles, hintTiles } from '../../core/policy/hint';
import { progressChances } from '../../core/policy/progress';
import { solve } from '../../core/solver';
import type { SolverResult } from '../../core/solver';
import { createGame } from '../../core/game';
import { gameFromLayout } from '../../core/testing/layout';
import type { BoardView, TileIndex } from '../../core/types';
import { BOARD_STORAGE_KEY } from '../board';
import { GameSession } from '../session.svelte';
import type { Clock, SessionOptions } from '../session.svelte';
import type { SolverClient } from '../solverClient';
import { memoryStorage } from './storage';

/** A solver client whose answers the test hands out by hand. */
export function manualClient() {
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
export const instantClient: SolverClient = {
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

export function fakeClock() {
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

/** Lets promise callbacks run. */
export const settle = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0));

// Opening tile 7 opens the lower two rows and stops there: tiles 0 and 2 are
// then provably mines and tile 1 provably safe. Opening tile 1 wins.
export const TWO_MINES = ['*.*', '...', '...'];
// One click on tile 8 opens everything safe and wins.
export const ONE_CLICK = ['*..', '...', '...'];
// After opening tiles 1 and 3 nothing is certain, and tile 2 is the least
// likely mine (1/3 against 2/3 everywhere else).
export const UNCERTAIN = ['..*..**'];
// After opening tile 0 (a 1), tiles 2, 3, 6 and 7 are the least likely mines.
// Opening 2 or 6 always proves another tile safe; a corner (3 or 7) never does.
export const TIED = ['....', '.*.*'];

export function setup(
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

/** A session on real boards of the size asked for. */
export function onBoards(options: SessionOptions = {}) {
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

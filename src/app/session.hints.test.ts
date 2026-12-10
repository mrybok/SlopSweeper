import { describe, expect, it } from 'vitest';
import { hintTiles } from '../core/policy/hint';
import { solve } from '../core/solver';
import { FLAGGED } from '../core/types';
import type { SolverClient } from './solverClient';
import {
  manualClient,
  settle,
  TWO_MINES,
  UNCERTAIN,
  TIED,
  setup,
} from './testing/session';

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

  it('asks the worker for nothing once the game is over', () => {
    const { hints, client } = manualClient();
    const { session } = setup(TWO_MINES, client);
    session.reveal(0);
    expect(session.status).toBe('lost');
    session.requestHint();
    expect(hints).toHaveLength(0);
  });
});

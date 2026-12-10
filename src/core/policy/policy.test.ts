import { describe, expect, it } from 'vitest';
import { reveal, toView } from '../game';
import { solve } from '../solver';
import type { SolverResult } from '../solver';
import { parseView } from '../solver/testing/ascii';
import { gameFromLayout } from '../testing/layout';
import type { BoardView } from '../types';
import { openingOf, POLICIES, policyNamed } from './index';
import type { Position } from './index';
import { borderTiles, safestTiles } from './safest';

function position(view: BoardView, random = 0): Position {
  return { view, solver: solve(view), random: () => random };
}

function guess(name: string, at: Position): number {
  return POLICIES.get(name)!.guess(at);
}

/** The policy's guess, and the picks it told of on the way. */
function picks(name: string, view: BoardView, random = 0) {
  const seen: [tile: number, among: number][] = [];
  const tile = guess(name, {
    ...position(view, random),
    picked: (picked, among) => seen.push([picked, among]),
  });
  return { tile, seen };
}

// As in the session's tests: one unit of work rates tiles 0, 1 and 9 and
// leaves the other eleven closed tiles without a value.
function cutShort(layout: string[]): number[] {
  let game = gameFromLayout(layout);
  game = reveal(reveal(game, 8), 13);
  const view = toView(game);
  const result = solve(view, { nodeBudget: 1 });
  expect(result.status).toBe('partial');
  return safestTiles(view, result);
}

describe('safestTiles', () => {
  it('is every closed tile when nothing has been solved', () => {
    expect(safestTiles(parseView(['..', '..'], 1), null)).toEqual([0, 1, 2, 3]);
  });

  it('is the proven safe tiles when there are any', () => {
    // The only mine is next to the 1, so the two tiles away from it are safe.
    const view = parseView(['1..', '...'], 1);
    expect(safestTiles(view, solve(view))).toEqual([2, 5]);
  });

  it('is every tile that shares the lowest probability, ascending', () => {
    // The 1's neighbours (1, 4 and 5) hold one mine, 1/3 each. The other
    // mine is on tiles 2, 3, 6 and 7, 1/4 each.
    const view = parseView(['1...', '....'], 2);
    expect(safestTiles(view, solve(view))).toEqual([2, 3, 6, 7]);
  });

  it('leaves out flagged tiles and proven mines', () => {
    const flagged = parseView(['1.F.', '....'], 2);
    expect(safestTiles(flagged, solve(flagged))).toEqual([3, 6, 7]);
    // The one closed tile is the mine.
    const mine = parseView(['.1'], 1);
    expect(safestTiles(mine, solve(mine))).toEqual([]);
  });

  it('ranks tiles without a value by their average', () => {
    // Rated: 2 mines in 3. The rest: the third mine among 11 tiles.
    const others = cutShort(['**....*.', '........']);
    expect(others).toHaveLength(11);
    expect(others).not.toContain(0);
    // Rated: 1 mine in 3. The rest: 6 mines among 11 tiles.
    expect(cutShort(['*.**..**', '..**....'])).toEqual([0, 1, 9]);
  });
});

/** A partial answer for a row of tiles, with these chances of a mine. */
function rated(chances: number[]): SolverResult {
  return {
    status: 'partial',
    probabilities: Float64Array.from(chances),
    frontier: new Uint8Array(chances.length),
    residual: null,
    safe: [],
    mines: [],
  };
}

describe('safestTiles without a value for every tile', () => {
  const NONE = Number.NaN;
  const row = parseView(['.....'], 2);

  it('gives the rest the mines the known values leave, shared evenly', () => {
    // The two rated tiles expect 1.2 mines between them, which leaves 0.8
    // for the other three: 0.267 each, less than either.
    expect(safestTiles(row, rated([0.3, NONE, NONE, NONE, 0.9]))).toEqual([
      1, 2, 3,
    ]);
    // Here they expect 0.4, which leaves 1.6: 0.533 each, more than either.
    expect(safestTiles(row, rated([0.3, NONE, NONE, NONE, 0.1]))).toEqual([4]);
    // And here 1 is left for two tiles: 0.5 each, as likely as the rated.
    expect(
      safestTiles(parseView(['....'], 2), rated([0.5, NONE, NONE, 0.5])),
    ).toEqual([0, 1, 2, 3]);
  });
});

describe('borderTiles', () => {
  it('is the corners while nothing is open', () => {
    expect(borderTiles(parseView(['....', '....', '....'], 2), null)).toEqual([
      0, 3, 8, 11,
    ]);
    expect(borderTiles(parseView(['....'], 1), null)).toEqual([0, 3]);
    expect(borderTiles(parseView(['.', '.', '.'], 1), null)).toEqual([0, 2]);
    expect(borderTiles(parseView(['.'], 0), null)).toEqual([0]);
  });

  it('leaves out flagged corners, and takes sides when no corner is left', () => {
    expect(borderTiles(parseView(['F..', '...'], 2), null)).toEqual([2, 3, 5]);
    expect(borderTiles(parseView(['F.F', '...', 'F.F'], 2), null)).toEqual([
      1, 3, 5, 7,
    ]);
  });

  it('is the safest tiles with the fewest neighbours once a tile is open', () => {
    // The safest are 2, 3, 6 and 7; of those, 3 and 7 are corners.
    const view = parseView(['1...', '....'], 2);
    expect(borderTiles(view, solve(view))).toEqual([3, 7]);
    // The safest are 5 to 8, 10 to 13 and 15 to 18: the sides come first.
    const wide = parseView(['1....', '.....', '.....', '....1'], 4);
    const safest = safestTiles(wide, solve(wide));
    expect(safest).toContain(7);
    expect(safest).toContain(12);
    const hinted = borderTiles(wide, solve(wide));
    expect(hinted.every((tile) => safest.includes(tile))).toBe(true);
    expect(hinted).not.toContain(7);
    expect(hinted).not.toContain(12);
  });

  it('never leaves a proven safe tile for a tile that is not', () => {
    // Tiles 2 and 5 are safe; 5 is a corner and 2 is on a side of this board.
    const view = parseView(['1..', '...'], 1);
    expect(safestTiles(view, solve(view))).toEqual([2, 5]);
    expect(borderTiles(view, solve(view))).toEqual([2, 5]);
  });
});

describe('policies', () => {
  const ties = parseView(['1...', '....'], 2);

  it('first takes the first of the safest tiles', () => {
    expect(guess('first', position(ties, 0.99))).toBe(2);
  });

  it('random takes any of the safest tiles, by the position’s generator', () => {
    const seen = [0, 0.25, 0.5, 0.99].map((value) =>
      guess('random', position(ties, value)),
    );
    expect(seen).toEqual([2, 3, 6, 7]);
  });

  it('centre opens the middle first and then plays as first', () => {
    const untouched = parseView(['.....', '.....', '.....'], 3);
    expect(guess('centre', position(untouched))).toBe(7);
    expect(guess('first', position(untouched))).toBe(0);
    expect(guess('centre', position(ties))).toBe(2);
  });

  it('open where their name says and then play as random', () => {
    // 3 rows by 5 columns: the left and right sides are the short ones.
    const wide = parseView(['.....', '.....', '.....'], 3);
    expect(guess('random-corner', position(wide))).toBe(0);
    expect(guess('random-short-edge', position(wide))).toBe(5);
    expect(guess('random-long-edge', position(wide))).toBe(2);
    expect(guess('random-centre', position(wide))).toBe(7);
    expect(guess('random-inner-corner', position(wide))).toBe(6);
    // 5 rows by 3 columns: now the top and bottom are.
    const tall = parseView(['...', '...', '...', '...', '...'], 3);
    expect(guess('random-short-edge', position(tall))).toBe(1);
    expect(guess('random-long-edge', position(tall))).toBe(6);
    expect(guess('random-centre', position(tall))).toBe(7);
    expect(guess('random-inner-corner', position(tall))).toBe(4);
    // A board with a single row has no tile in from the corner that way.
    expect(guess('random-inner-corner', position(parseView(['....'], 1)))).toBe(
      1,
    );
    // Nor has a board with a single column, the other way.
    expect(
      guess('random-inner-corner', position(parseView(['.', '.', '.'], 1))),
    ).toBe(1);
    // On a square board the left side counts as the short one.
    const square = parseView(['...', '...', '...'], 2);
    expect(guess('random-short-edge', position(square))).toBe(3);
    expect(guess('random-long-edge', position(square))).toBe(1);
    // The hint's own play has the same first clicks to its name.
    expect(guess('trade-corner', position(wide))).toBe(0);
    expect(guess('trade-short-edge', position(wide))).toBe(5);
    expect(guess('trade-long-edge', position(wide))).toBe(2);
    expect(guess('trade-centre', position(wide))).toBe(7);
    expect(guess('trade-inner-corner', position(wide))).toBe(6);
    // So have the other rules, from the middle of the board.
    for (const rule of [
      'certain',
      'border',
      'zero',
      'progress',
      'endgame',
      'proven',
    ]) {
      expect(guess(`${rule}-centre`, position(wide, 0.99))).toBe(7);
      expect(guess(`${rule}-centre`, position(ties, 0.5))).toBe(
        guess(`${rule}-corner`, position(ties, 0.5)),
      );
    }
    // After the first click the opening no longer matters.
    for (const name of ['corner', 'short-edge', 'long-edge', 'centre']) {
      expect(guess(`random-${name}`, position(ties, 0.5))).toBe(6);
    }
  });

  it('certain-corner ignores the probabilities but not the proven mines', () => {
    const untouched = parseView(['.....', '.....', '.....'], 3);
    expect(guess('certain-corner', position(untouched, 0.99))).toBe(0);
    // Closed: 1 to 7. The likelier tiles 1, 4 and 5 are candidates too.
    const seen = [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.99].map((value) =>
      guess('certain-corner', position(ties, value)),
    );
    expect(seen).toEqual([1, 2, 3, 4, 5, 6, 7]);
    // The 1 below tile 0 has no other closed neighbour, so tile 0 is a mine.
    const mine = parseView(['.1...', '11...'], 2);
    expect(solve(mine).mines).toEqual([0]);
    expect(guess('certain-corner', position(mine, 0))).toBe(2);
    expect(guess('certain-corner', position(mine, 0.99))).toBe(9);
  });

  it('border-corner takes a tile with the fewest neighbours', () => {
    const untouched = parseView(['.....', '.....', '.....'], 3);
    expect(guess('border-corner', position(untouched, 0.99))).toBe(0);
    // Of the equals 2, 3, 6 and 7, tiles 3 and 7 are corners.
    const seen = [0, 0.25, 0.5, 0.99].map((value) =>
      guess('border-corner', position(ties, value)),
    );
    expect(seen).toEqual([3, 3, 7, 7]);
  });

  describe('tell of the picks they make at random', () => {
    it('with the tile and the number of tiles it was picked among', () => {
      expect(picks('random', ties, 0.5)).toEqual({ tile: 6, seen: [[6, 4]] });
      expect(picks('border-corner', ties, 0.5)).toEqual({
        tile: 7,
        seen: [[7, 2]],
      });
      expect(picks('progress-corner', ties, 0.5)).toEqual({
        tile: 6,
        seen: [[6, 2]],
      });
      expect(picks('trade-corner', ties, 0.5)).toEqual({
        tile: 6,
        seen: [[6, 2]],
      });
      expect(picks('certain-corner', ties, 0)).toEqual({
        tile: 1,
        seen: [[1, 7]],
      });
    });

    it('also when there was only one tile to pick', () => {
      // Tile 4 alone is the least likely mine.
      const crowded = parseView(['1...', '.4..', '2...', '..3.'], 7);
      expect(picks('random', crowded, 0.99)).toEqual({
        tile: 4,
        seen: [[4, 1]],
      });
    });

    it('and not of a choice that is not random', () => {
      expect(picks('first', ties, 0.99)).toEqual({ tile: 2, seen: [] });
      const untouched = parseView(['.....', '.....', '.....'], 3);
      expect(picks('random-corner', untouched, 0.99)).toEqual({
        tile: 0,
        seen: [],
      });
      // Without an opening, the first click is a pick among every tile.
      expect(picks('random', untouched, 0)).toEqual({
        tile: 0,
        seen: [[0, 15]],
      });
    });

    it('under the endgame search too, whether or not it keeps the pick', () => {
      expect(picks('endgame-corner', ties, 0.5)).toEqual({
        tile: 6,
        seen: [[6, 2]],
      });
      // The search takes tile 3, which is not one of the least likely mines
      // the rule under it picked among (see hint.test.ts).
      const view = parseView(['....', '.2..'], 3);
      const { tile, seen } = picks('endgame-corner', view);
      expect(tile).toBe(3);
      expect(seen).toHaveLength(1);
      expect(seen[0]![0]).not.toBe(3);
      expect(seen[0]![1]).toBeGreaterThan(1);
    });

    it('drawing from the generator all the same when nobody listens', () => {
      for (const name of POLICIES.keys()) {
        let listened = 0;
        let alone = 0;
        const at = position(ties, 0.5);
        const heard = guess(name, {
          ...at,
          random: () => (listened++, 0.5),
          picked: () => {},
        });
        const unheard = guess(name, { ...at, random: () => (alone++, 0.5) });
        expect(heard, name).toBe(unheard);
        expect(listened, name).toBe(alone);
      }
    });
  });

  it('open any tile a name gives, without being listed', () => {
    const wide = parseView(['.....', '.....', '.....'], 3);
    expect(openingOf('random-at-2-3')).toEqual({ row: 2, col: 3 });
    expect(openingOf('trade-at-0-12')).toEqual({ row: 0, col: 12 });
    expect(openingOf('random-corner')).toBeNull();
    expect(openingOf('first-at-0-0')).toBeNull();
    expect(policyNamed('random-at-2-3')!.guess(position(wide))).toBe(13);
    expect(policyNamed('trade-at-1-4')!.guess(position(wide))).toBe(9);
    expect(policyNamed('trade-corner')).toBe(POLICIES.get('trade-corner'));
    expect(policyNamed('random-at-2')).toBeUndefined();
    expect(policyNamed('best')).toBeUndefined();
    expect(POLICIES.has('random-at-2-3')).toBe(false);
    // The whole name has to be of that form, not a part of it.
    expect(openingOf('a-random-at-2-3')).toBeNull();
    expect(openingOf('random-at-2-3-4')).toBeNull();
    expect(openingOf('trade-at-2-3rd')).toBeNull();
  });

  it('play on as the rule of their name after any first tile', () => {
    // Tile 4 alone is the least likely mine, which is what random takes; the
    // hint's play takes another (see trade.test.ts).
    const crowded = parseView(['1...', '.4..', '2...', '..3.'], 7);
    const byHint = guess('trade-corner', position(crowded));
    expect(byHint).not.toBe(4);
    expect(policyNamed('random-at-0-1')!.guess(position(crowded))).toBe(4);
    expect(policyNamed('trade-at-0-1')!.guess(position(crowded))).toBe(byHint);
  });

  it('say in a line what they do', () => {
    for (const [name, { summary }] of POLICIES) {
      expect(summary.length, name).toBeGreaterThan(10);
    }
    expect(policyNamed('random-at-2-3')!.summary).toBe(
      'as random-corner, but the first click is row 2, column 3, counted from 0',
    );
    expect(policyNamed('trade-at-1-4')!.summary).toBe(
      'as trade-corner, but the first click is row 1, column 4, counted from 0',
    );
  });

  it('are listed with the baseline first', () => {
    expect([...POLICIES.keys()]).toEqual([
      'first',
      'random',
      'centre',
      'random-corner',
      'random-short-edge',
      'random-long-edge',
      'random-centre',
      'random-inner-corner',
      'border-corner',
      'zero-corner',
      'progress-corner',
      'endgame-corner',
      'proven-corner',
      'trade-corner',
      'trade-short-edge',
      'trade-long-edge',
      'trade-centre',
      'trade-inner-corner',
      'certain-corner',
      'certain-centre',
      'border-centre',
      'zero-centre',
      'progress-centre',
      'endgame-centre',
      'proven-centre',
    ]);
  });
});

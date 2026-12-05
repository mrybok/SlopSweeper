import { describe, expect, it } from 'vitest';
import { reveal, toView } from '../game';
import { solve } from '../solver';
import { parseView } from '../solver/testing/ascii';
import { gameFromLayout } from '../testing/layout';
import type { BoardView } from '../types';
import { POLICIES } from './index';
import type { Position } from './index';
import { hintTiles, safestTiles } from './safest';

function position(view: BoardView, random = 0): Position {
  return { view, solver: solve(view), random: () => random };
}

function guess(name: string, at: Position): number {
  return POLICIES.get(name)!.guess(at);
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

describe('hintTiles', () => {
  it('is the corners while nothing is open', () => {
    expect(hintTiles(parseView(['....', '....', '....'], 2), null)).toEqual([
      0, 3, 8, 11,
    ]);
    expect(hintTiles(parseView(['....'], 1), null)).toEqual([0, 3]);
    expect(hintTiles(parseView(['.', '.', '.'], 1), null)).toEqual([0, 2]);
    expect(hintTiles(parseView(['.'], 0), null)).toEqual([0]);
  });

  it('leaves out flagged corners, and falls back when none is left', () => {
    expect(hintTiles(parseView(['F..', '...'], 2), null)).toEqual([2, 3, 5]);
    expect(hintTiles(parseView(['F.F', 'F.F'], 2), null)).toEqual([1, 4]);
  });

  it('is the safest tiles once anything is open', () => {
    const view = parseView(['1...', '....'], 2);
    const result = solve(view);
    expect(hintTiles(view, result)).toEqual(safestTiles(view, result));
    expect(hintTiles(view, result)).toEqual([2, 3, 6, 7]);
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
    // 5 rows by 3 columns: now the top and bottom are.
    const tall = parseView(['...', '...', '...', '...', '...'], 3);
    expect(guess('random-short-edge', position(tall))).toBe(1);
    expect(guess('random-long-edge', position(tall))).toBe(6);
    expect(guess('random-centre', position(tall))).toBe(7);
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

  it('are listed with the baseline first', () => {
    expect([...POLICIES.keys()]).toEqual([
      'first',
      'random',
      'centre',
      'random-corner',
      'random-short-edge',
      'random-long-edge',
      'random-centre',
      'certain-corner',
    ]);
  });
});

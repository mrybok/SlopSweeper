import { describe, expect, it } from 'vitest';
import { reveal, toView } from '../game';
import { solve } from '../solver';
import { parseView } from '../solver/testing/ascii';
import { gameFromLayout } from '../testing/layout';
import type { BoardView } from '../types';
import { POLICIES } from './index';
import type { Position } from './index';
import { safestTiles } from './safest';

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

  it('are listed with the baseline first', () => {
    expect([...POLICIES.keys()]).toEqual(['first', 'random', 'centre']);
  });
});

import { describe, expect, it } from 'vitest';
import { tileCount } from '../board';
import { solve, solveCounted } from '../solver';
import { parseView } from '../solver/testing/ascii';
import { bruteForce } from '../solver/testing/oracle';
import { randomPosition } from '../solver/testing/randomView';
import { CLOSED } from '../types';
import type { BoardView } from '../types';
import { POLICIES } from './index';
import {
  bestScored,
  lookaheadTiles,
  progressLayouts,
  withOpened,
  zeroLayouts,
} from './lookahead';
import type { Score } from './lookahead';
import { borderTiles, safestTiles } from './safest';

function closedTiles(view: BoardView): number[] {
  const tiles: number[] = [];
  for (let tile = 0; tile < tileCount(view); tile++) {
    if (view.cells[tile] === CLOSED) tiles.push(tile);
  }
  return tiles;
}

/** `progressLayouts` by exhaustion: every number, every layout. */
function progressByOracle(view: BoardView, tile: number): bigint {
  let sum = 0n;
  for (let shown = 0; shown <= 8; shown++) {
    const opened = withOpened(view, tile, shown);
    const { total, mineCounts } = bruteForce(opened);
    if (total === 0n) continue;
    if (closedTiles(opened).some((other) => mineCounts[other] === 0n)) {
      sum += total;
    }
  }
  return sum;
}

/** `zeroLayouts` by exhaustion. */
function zeroByOracle(view: BoardView, tile: number): bigint {
  const { total, mineCounts } = bruteForce(view);
  const cols = view.cols;
  let certain = 0;
  let undecided = 0;
  for (const other of closedTiles(view)) {
    const near =
      other !== tile &&
      Math.abs(Math.floor(other / cols) - Math.floor(tile / cols)) <= 1 &&
      Math.abs((other % cols) - (tile % cols)) <= 1;
    if (!near) continue;
    if (mineCounts[other] === total) certain++;
    else undecided++;
  }
  if (undecided === 0) return 0n;
  return bruteForce(withOpened(view, tile, certain)).total;
}

/** Small positions in which a tile has to be risked. */
function* guessPositions(): Generator<BoardView> {
  const sizes: [number, number][] = [
    [1, 7],
    [2, 4],
    [3, 3],
    [3, 4],
    [4, 4],
  ];
  for (const [rows, cols] of sizes) {
    for (let mines = 1; mines <= (rows * cols) / 2; mines++) {
      for (let seed = 0; seed < 25; seed++) {
        const view = randomPosition(
          { rows, cols, mines },
          seed * 7919 + cols,
          1 + (seed % 5),
        );
        const solver = solve(view);
        if (solver.status !== 'ok' || solver.safe.length > 0) continue;
        if (closedTiles(view).length === view.mines) continue;
        yield view;
      }
    }
  }
}

/** A score whose count always runs out of budget. */
const cutShort: Score = (view, _solver, tile) =>
  solveCounted(withOpened(view, tile, 0), { nodeBudget: 0 }).layouts;

const neverScored: Score = () => {
  throw new Error('scored a tile');
};

const favoursTile2: Score = (_view, _solver, tile) => (tile === 2 ? 5n : 1n);

function guess(name: string, view: BoardView, random: number): number {
  return POLICIES.get(name)!.guess({
    view,
    solver: solve(view),
    random: () => random,
  });
}

describe('withOpened', () => {
  it('opens one tile and leaves the view it was given alone', () => {
    const view = parseView(['1..', '...'], 1);
    const opened = withOpened(view, 2, 0);
    expect([...opened.cells]).toEqual([1, CLOSED, 0, CLOSED, CLOSED, CLOSED]);
    expect(view.cells[2]).toBe(CLOSED);
    expect(opened.mines).toBe(1);
  });

  it('splits the layouts in which the tile is safe by the number shown', () => {
    let checked = 0;
    for (const view of guessPositions()) {
      const { total, mineCounts } = bruteForce(view);
      for (const tile of closedTiles(view)) {
        let safe = 0n;
        for (let shown = 0; shown <= 8; shown++) {
          const opened = withOpened(view, tile, shown);
          const { layouts } = solveCounted(opened);
          expect(layouts).toBe(bruteForce(opened).total);
          safe += layouts!;
        }
        expect(safe).toBe(total - mineCounts[tile]!);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });
});

describe('scores', () => {
  // The mine next to the 1 is tile 1. The other is on one of tiles 2 to 6.
  const row = parseView(['1......'], 2);
  // One mine on tiles 1, 4 and 5, the other on tiles 2, 3, 6 and 7.
  const twoRows = parseView(['1...', '....'], 2);

  it('zeroLayouts counts the layouts with no undecided mine around', () => {
    const solver = solve(row);
    expect(solver.mines).toEqual([1]);
    const scores = [2, 3, 4, 5, 6].map((tile) =>
      zeroLayouts(row, solver, tile),
    );
    // Tile 2 needs tile 3 clear, tile 6 needs tile 5 clear; the others need
    // two tiles clear.
    expect(scores).toEqual([3n, 2n, 2n, 2n, 3n]);
  });

  it('zeroLayouts is nothing for a tile whose number is known beforehand', () => {
    // Tile 2 is a mine or it is not, and its only neighbour is open.
    const view = parseView(['.1.'], 1);
    expect(zeroLayouts(view, solve(view), 2)).toBe(0n);
  });

  it('progressLayouts counts the layouts that prove another tile safe', () => {
    const solver = solve(twoRows);
    // A corner sees only the other three tiles of its group, so it shows 1
    // and says nothing new.
    expect(progressLayouts(twoRows, solver, 3)).toBe(0n);
    expect(progressLayouts(twoRows, solver, 7)).toBe(0n);
    // Tiles 2 and 6 also see tiles 1 and 5. Showing 1, the 1's mine is on
    // tile 4; showing 2, tile 4 is safe. Either way something is proven, in
    // all 9 layouts in which the tile is safe.
    expect(progressLayouts(twoRows, solver, 2)).toBe(9n);
    expect(progressLayouts(twoRows, solver, 6)).toBe(9n);
  });

  it('agree with exhaustion on random small positions', () => {
    let checked = 0;
    let withProgress = 0;
    for (const view of guessPositions()) {
      const solver = solve(view);
      for (const tile of closedTiles(view)) {
        if (solver.probabilities[tile] === 1) continue;
        const progress = progressLayouts(view, solver, tile);
        expect(progress).toBe(progressByOracle(view, tile));
        expect(zeroLayouts(view, solver, tile)).toBe(zeroByOracle(view, tile));
        checked++;
        if (progress! > 0n) withProgress++;
      }
    }
    expect(checked).toBeGreaterThan(1000);
    expect(withProgress).toBeGreaterThan(300);
  });

  it('are null when a count runs out of budget', () => {
    const solver = solve(twoRows);
    expect(bestScored(twoRows, solver, [2, 3], cutShort)).toBeNull();
  });
});

describe('bestScored', () => {
  it('keeps the tiles with the highest score, ascending', () => {
    const view = parseView(['1...', '....'], 2);
    const solver = solve(view);
    const tied = safestTiles(view, solver);
    expect(tied).toEqual([2, 3, 6, 7]);
    expect(bestScored(view, solver, tied, progressLayouts)).toEqual([2, 6]);
    expect(bestScored(view, solver, tied, favoursTile2)).toEqual([2]);
  });

  it('scores tiles away from the numbers once per number of neighbours', () => {
    // Only the three tiles around the 1 touch a number. Away from them and
    // their neighbours, a corner is like the other corner, a side tile like
    // any side tile, and so on.
    const view = parseView(
      ['1.....', '......', '......', '......', '......', '......'],
      8,
    );
    const solver = solve(view);
    const tied = safestTiles(view, solver);
    expect(tied).toHaveLength(32);

    for (const score of [zeroLayouts, progressLayouts]) {
      const calls: number[] = [];
      const counting: Score = (v, s, tile) => {
        calls.push(tile);
        return score(v, s, tile);
      };
      const best = bestScored(view, solver, tied, counting);
      // 5 tiles are next to a tile that touches the 1; of the other 27, one
      // corner, one side tile and one inner tile are scored.
      expect(calls).toHaveLength(5 + 3);

      const scores = tied.map((tile) => score(view, solver, tile)!);
      const highest = scores.reduce((a, b) => (a > b ? a : b));
      expect(best).toEqual(tied.filter((_, i) => scores[i] === highest));
    }
  });
});

describe('lookaheadTiles', () => {
  const twoRows = parseView(['1...', '....'], 2);

  it('is the safest tiles with the highest score', () => {
    const solver = solve(twoRows);
    expect(lookaheadTiles(twoRows, solver, favoursTile2)).toEqual([2]);
    expect(lookaheadTiles(twoRows, solver, progressLayouts)).toEqual([2, 6]);
    // The border rule would point at the corners.
    expect(borderTiles(twoRows, solver)).toEqual([3, 7]);
  });

  it('leaves out flagged tiles', () => {
    const flagged = parseView(['1.F.', '....'], 2);
    expect(lookaheadTiles(flagged, solve(flagged), progressLayouts)).toEqual([
      6,
    ]);
  });

  it('is the proven safe tiles when there are any, by the border rule', () => {
    // Tiles 2 and 5 are safe, and no score is asked for.
    const view = parseView(['1..', '...'], 1);
    expect(lookaheadTiles(view, solve(view), neverScored)).toEqual([2, 5]);
  });

  it('is the one safest tile without scoring it', () => {
    // Tile 2 is a mine with probability 1/3, every other tile with 2/3.
    const view = parseView(['.1.1...'], 3);
    const solver = solve(view);
    expect(safestTiles(view, solver)).toEqual([2]);
    expect(lookaheadTiles(view, solver, neverScored)).toEqual([2]);
  });

  it('follows the border rule without a complete answer or a score', () => {
    expect(lookaheadTiles(twoRows, null, neverScored)).toEqual(
      borderTiles(twoRows, null),
    );
    const partial = solve(twoRows, { nodeBudget: 0 });
    expect(partial.status).toBe('partial');
    expect(lookaheadTiles(twoRows, partial, neverScored)).toEqual(
      borderTiles(twoRows, partial),
    );
    expect(lookaheadTiles(twoRows, solve(twoRows), cutShort)).toEqual([3, 7]);
  });
});

describe('lookahead policies', () => {
  it('open a corner first', () => {
    const untouched = parseView(['.....', '.....', '.....'], 3);
    expect(guess('zero-corner', untouched, 0.99)).toBe(0);
    expect(guess('progress-corner', untouched, 0.99)).toBe(0);
  });

  it('zero-corner takes the tile most likely to show its lowest number', () => {
    const row = parseView(['1......'], 2);
    expect(guess('zero-corner', row, 0)).toBe(2);
    expect(guess('zero-corner', row, 0.99)).toBe(6);
  });

  it('progress-corner takes the tile most likely to prove another safe', () => {
    const twoRows = parseView(['1...', '....'], 2);
    expect(guess('progress-corner', twoRows, 0)).toBe(2);
    expect(guess('progress-corner', twoRows, 0.99)).toBe(6);
    // The border rule would take a corner here.
    expect(guess('border-corner', twoRows, 0)).toBe(3);
  });

  it('play by the border rule when the solver ran out of budget', () => {
    const view = parseView(['1...', '....'], 2);
    const partial = solve(view, { nodeBudget: 0 });
    expect(partial.status).toBe('partial');
    for (const name of ['zero-corner', 'progress-corner']) {
      const at = { view, solver: partial, random: () => 0 };
      expect(POLICIES.get(name)!.guess(at)).toBe(
        POLICIES.get('border-corner')!.guess(at),
      );
    }
  });
});

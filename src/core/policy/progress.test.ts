import { describe, expect, it } from 'vitest';
import { solve } from '../solver';
import { formatView, parseView } from '../solver/testing/ascii';
import { bruteForce } from '../solver/testing/oracle';
import { randomPosition } from '../solver/testing/randomView';
import { CLOSED } from '../types';
import { progressChances } from './progress';
import { riskFigure } from './risk';
import { safestTiles } from './safest';
import {
  closedTiles,
  guessPositions,
  provenByOracle,
} from './testing/exhaustion';
import { tradeTiles } from './trade';

// One mine on tiles 1, 4 and 5 (next to the 1), the other on tiles 2, 3, 6
// and 7: 12 layouts.
const twoRows = parseView(['1...', '....'], 2);

describe('progressChances', () => {
  it('is the chance that a tile is safe and proves another tile safe', () => {
    const chances = progressChances(twoRows, solve(twoRows))!;
    // Tiles 2 and 6 are safe in 9 layouts and always prove a tile safe then;
    // the corners 3 and 7 are as safe and never do.
    expect(chances[2]).toBeCloseTo(9 / 12, 12);
    expect(chances[6]).toBeCloseTo(9 / 12, 12);
    expect(chances[3]).toBe(0);
    expect(chances[7]).toBe(0);
    // The open tile has none.
    expect(chances[0]).toBeNaN();
  });

  it('agrees with exhaustion on random small positions', () => {
    let checked = 0;
    for (const view of guessPositions()) {
      const where = formatView(view).join('/');
      const chances = progressChances(view, solve(view))!;
      expect(chances, where).not.toBeNull();
      const layouts = bruteForce(view).total;
      view.cells.forEach((cell, tile) => {
        if (cell !== CLOSED) {
          expect(chances[tile], where).toBeNaN();
          return;
        }
        const { progress } = provenByOracle(view, tile);
        expect(chances[tile], `${where} tile ${tile}`).toBeCloseTo(
          Number(progress) / Number(layouts),
          12,
        );
        checked++;
      });
    }
    expect(checked).toBeGreaterThan(1000);
  });

  it('gives a proven mine no chance, and a flagged tile the chance it has', () => {
    let mines = 0;
    for (const view of guessPositions()) {
      const solver = solve(view);
      const chances = progressChances(view, solver)!;
      for (const tile of solver.mines) {
        expect(chances[tile]).toBe(0);
        mines++;
      }
    }
    expect(mines).toBeGreaterThan(20);

    const plain = progressChances(twoRows, solve(twoRows))!;
    const flagged = parseView(['1.F.', '....'], 2);
    // Flags tell the solver nothing, so nothing changes, the flagged tile
    // included: its figure is there when the flag comes off.
    expect(progressChances(flagged, solve(flagged))).toEqual(plain);
  });

  it('counts tiles away from the numbers once for each number of neighbours', () => {
    // Enough of them that a corner, a side tile and an inner one occur twice.
    let checked = 0;
    for (let seed = 0; seed < 6; seed++) {
      const view = randomPosition({ rows: 4, cols: 5, mines: 4 }, seed, 1);
      const solver = solve(view);
      if (solver.status !== 'ok' || solver.safe.length > 0) continue;
      const chances = progressChances(view, solver)!;
      const layouts = Number(bruteForce(view).total);
      for (const tile of closedTiles(view)) {
        expect(chances[tile]).toBeCloseTo(
          Number(provenByOracle(view, tile).progress) / layouts,
          12,
        );
      }
      checked++;
    }
    expect(checked).toBeGreaterThan(1);
  });

  it('is null when a tile is proven safe: there is nothing to weigh', () => {
    const view = parseView(['1..', '...'], 1);
    expect(solve(view).safe).toEqual([2, 5]);
    expect(progressChances(view, solve(view))).toBeNull();
  });

  it('is null without a complete answer, and when the work runs past its budget', () => {
    const partial = solve(twoRows, { nodeBudget: 0 });
    expect(partial.status).toBe('partial');
    expect(progressChances(twoRows, partial)).toBeNull();
    expect(progressChances(twoRows, solve(twoRows), 1)).toBeNull();
    expect(progressChances(twoRows, solve(twoRows), 10_000)).not.toBeNull();
  });
});

describe('riskFigure', () => {
  it('is the chance of a mine when only safety counts', () => {
    expect(riskFigure(0.07, 0.5, 100)).toBe(0.07);
    expect(riskFigure(1 / 3, 0, 100)).toBe(1 / 3);
  });

  it('is the chance of a mine or of no progress when only progress counts', () => {
    expect(riskFigure(0.2, 0.75, 0)).toBeCloseTo(0.25, 12);
    expect(riskFigure(0.2, 0, 0)).toBe(1);
  });

  it('weighs the two between', () => {
    // 0.9 × 0.25 + 0.1 × (1 − 0.75)
    expect(riskFigure(0.25, 0.75, 90)).toBeCloseTo(0.25, 12);
    // 0.9 × 0.25 + 0.1 × 1
    expect(riskFigure(0.25, 0, 90)).toBeCloseTo(0.325, 12);
    expect(riskFigure(0.25, 0.5, 50)).toBeCloseTo(0.375, 12);
  });

  it('is 1 for a proven mine whatever the weights', () => {
    for (const safety of [0, 5, 50, 90, 100]) {
      expect(riskFigure(1, 0, safety)).toBe(1);
    }
  });

  it('is lowest on the tiles the trade takes with the same weights', () => {
    let checked = 0;
    let notSafest = 0;
    for (const view of guessPositions()) {
      const where = formatView(view).join('/');
      const solver = solve(view);
      const chances = progressChances(view, solver)!;
      const tiles = closedTiles(view);
      for (const safety of [0, 25, 50, 90, 95]) {
        const figures = tiles.map((tile) =>
          riskFigure(solver.probabilities[tile]!, chances[tile]!, safety),
        );
        const lowest = Math.min(...figures);
        const taken = tradeTiles(
          view,
          solver,
          BigInt(safety),
          BigInt(100 - safety),
        )!;
        for (const tile of taken) {
          const figure = figures[tiles.indexOf(tile)]!;
          expect(figure, `${where} at ${safety}`).toBeCloseTo(lowest, 12);
        }
        if (safety === 50 && !safestTiles(view, solver).includes(taken[0]!)) {
          notSafest++;
        }
      }
      checked++;
    }
    expect(checked).toBeGreaterThan(150);
    expect(notSafest).toBeGreaterThan(10);
  });
});

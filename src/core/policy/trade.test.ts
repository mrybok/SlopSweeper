import { describe, expect, it } from 'vitest';
import { solve, solveCounted } from '../solver';
import { formatView, parseView } from '../solver/testing/ascii';
import { randomPosition } from '../solver/testing/randomView';
import type { BoardView } from '../types';
import { ENDGAME_MAX_LAYOUTS, endgameChoice } from './endgame';
import { POLICIES } from './index';
import { safestTiles } from './safest';
import {
  closedTiles,
  guessPositions,
  provenByOracle,
} from './testing/exhaustion';
import { SAFETY_WEIGHT, share, tradeTiles, tradeWorth } from './trade';

function worthByOracle(view: BoardView, tile: number, weight: bigint): bigint {
  const { safe, progress } = provenByOracle(view, tile);
  return weight * safe + progress;
}

function guess(name: string, view: BoardView, random: number): number {
  return POLICIES.get(name)!.guess({
    view,
    solver: solve(view),
    random: () => random,
  });
}

// One mine on tiles 1, 4 and 5 (next to the 1), the other on tiles 2, 3, 6
// and 7: 12 layouts.
const twoRows = parseView(['1...', '....'], 2);
// 28 layouts. Tile 4 is the safest, safe in 17 of them, and proves a tile
// safe in 2 of those. Tile 12 is safe in 16 and proves a tile safe in all
// 16.
const crowded = parseView(['1...', '.4..', '2...', '..3.'], 7);
// 7 layouts. Tile 6 is safe in 6 of them and proves a tile safe in 3; tile 2
// is safe in 5 and proves a tile safe in all 5.
const corners = parseView(['.2.', '...', '..2'], 3);

describe('share', () => {
  it('divides counts', () => {
    expect(share(1n, 4n)).toBe(0.25);
    expect(share(0n, 7n)).toBe(0);
    expect(share(7n, 7n)).toBe(1);
    expect(share(2n, 3n)).toBeCloseTo(2 / 3, 15);
  });

  it('divides counts far too large for a float', () => {
    const whole = 10n ** 400n;
    expect(share(whole / 8n, whole)).toBe(0.125);
    expect(share(whole / 3n, whole)).toBeCloseTo(1 / 3, 15);
  });
});

describe('tradeWorth', () => {
  it('counts safe layouts by the weight, and progress once more', () => {
    const solver = solve(twoRows);
    // Tile 3 is safe in 9 layouts and proves nothing in any of them.
    expect(tradeWorth(twoRows, solver, 3)).toBe(9n * 9n);
    // Tile 2 is safe in 9 too and always proves a tile safe.
    expect(tradeWorth(twoRows, solver, 2)).toBe(9n * 9n + 9n);
    expect(tradeWorth(twoRows, solver, 2, 4n)).toBe(4n * 9n + 9n);
  });

  it('weighs safety nine times by default', () => {
    expect(SAFETY_WEIGHT).toBe(9n);
  });

  it('agrees with exhaustion on random small positions', () => {
    let checked = 0;
    for (const view of guessPositions()) {
      const where = formatView(view).join('/');
      const solver = solve(view);
      for (const tile of closedTiles(view)) {
        if (solver.probabilities[tile] === 1) continue;
        expect(tradeWorth(view, solver, tile), where).toBe(
          worthByOracle(view, tile, SAFETY_WEIGHT),
        );
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });
});

describe('tradeTiles', () => {
  it('passes over the safest tile for one that tells far more', () => {
    const solver = solve(crowded);
    expect(safestTiles(crowded, solver)).toEqual([4]);
    expect(tradeWorth(crowded, solver, 4)).toBe(9n * 17n + 2n);
    expect(tradeWorth(crowded, solver, 12)).toBe(9n * 16n + 16n);
    expect(tradeTiles(crowded, solver)).toEqual([12]);
  });

  it('keeps to the safest tile when the other does not tell enough more', () => {
    const solver = solve(corners);
    expect(safestTiles(corners, solver)).toEqual([6]);
    // 9 × 6 + 3 against 9 × 5 + 5.
    expect(tradeTiles(corners, solver)).toEqual([6]);
    // With safety counting only twice: 2 × 6 + 3 against 2 × 5 + 5.
    expect(tradeTiles(corners, solver, 2n)).toEqual([2, 6]);
    expect(tradeTiles(corners, solver, 1n)).toEqual([2]);
  });

  it('keeps every tile that is worth the most', () => {
    expect(tradeTiles(twoRows, solve(twoRows))).toEqual([2, 6]);
  });

  it('leaves out flagged tiles', () => {
    const flagged = parseView(['1.F.', '....'], 2);
    expect(tradeTiles(flagged, solve(flagged))).toEqual([6]);
  });

  it('is null when a tile is proven safe', () => {
    const view = parseView(['1..', '...'], 1);
    expect(tradeTiles(view, solve(view))).toBeNull();
  });

  it('is null without a complete answer', () => {
    const partial = solve(twoRows, { nodeBudget: 0 });
    expect(partial.status).toBe('partial');
    expect(tradeTiles(twoRows, partial)).toBeNull();
  });

  it('agrees with exhaustion over every tile on random small positions', () => {
    let checked = 0;
    let notSafest = 0;
    for (const view of guessPositions()) {
      const where = formatView(view).join('/');
      const solver = solve(view);
      const tiles = closedTiles(view).filter(
        (tile) => solver.probabilities[tile] !== 1,
      );
      for (const weight of [1n, 3n, SAFETY_WEIGHT, 1000n]) {
        const worths = tiles.map((tile) => worthByOracle(view, tile, weight));
        const highest = worths.reduce((a, b) => (a > b ? a : b));
        const best = tiles.filter((_, i) => worths[i] === highest);
        const chosen = tradeTiles(view, solver, weight);
        expect(chosen, where).toEqual(best);
        const safest = safestTiles(view, solver);
        if (weight === 1n && !safest.includes(chosen![0]!)) notSafest++;
        // With safety counting for nearly everything, only the safest
        // tiles are left.
        if (weight === 1000n) {
          for (const tile of chosen!) expect(safest, where).toContain(tile);
        }
      }
      checked++;
    }
    expect(checked).toBeGreaterThan(150);
    expect(notSafest).toBeGreaterThan(10);
  });
});

describe('tradeTiles with a weight on each', () => {
  it('goes by the ratio of the two alone', () => {
    let checked = 0;
    for (const view of guessPositions()) {
      const solver = solve(view);
      expect(tradeTiles(view, solver, 90n, 10n)).toEqual(
        tradeTiles(view, solver),
      );
      expect(tradeTiles(view, solver, 6n, 3n)).toEqual(
        tradeTiles(view, solver, 2n),
      );
      checked++;
    }
    expect(checked).toBeGreaterThan(150);
  });

  it('counts progress as often as it is told', () => {
    const solver = solve(corners);
    // Tile 6: safe in 6, progress in 3. Tile 2: safe in 5, progress in 5.
    expect(tradeWorth(corners, solver, 6, 1n, 3n)).toBe(6n + 3n * 3n);
    expect(tradeWorth(corners, solver, 2, 1n, 3n)).toBe(5n + 3n * 5n);
    expect(tradeTiles(corners, solver, 1n, 3n)).toEqual([2]);
  });

  it('with no weight on progress, takes the tiles safe in the most layouts', () => {
    let checked = 0;
    for (const view of guessPositions()) {
      const where = formatView(view).join('/');
      const tiles = closedTiles(view);
      const safe = tiles.map((tile) => provenByOracle(view, tile).safe);
      const most = safe.reduce((a, b) => (a > b ? a : b));
      expect(tradeTiles(view, solve(view), 1n, 0n), where).toEqual(
        tiles.filter((_, i) => safe[i] === most),
      );
      checked++;
    }
    expect(checked).toBeGreaterThan(150);
  });

  it('with no weight on safety, takes the tile that tells the most, and of equals the safest', () => {
    let checked = 0;
    let nothingTold = 0;
    let safetyDecided = 0;
    for (const view of guessPositions()) {
      const where = formatView(view).join('/');
      const solver = solve(view);
      const tiles = closedTiles(view).filter(
        (tile) => solver.probabilities[tile] !== 1,
      );
      const counts = tiles.map((tile) => provenByOracle(view, tile));
      const most = counts
        .map(({ progress }) => progress)
        .reduce((a, b) => (a > b ? a : b));
      const telling = counts.filter(({ progress }) => progress === most);
      const safest = telling
        .map(({ safe }) => safe)
        .reduce((a, b) => (a > b ? a : b));
      expect(tradeTiles(view, solver, 0n, 1n), where).toEqual(
        tiles.filter(
          (_, i) => counts[i]!.progress === most && counts[i]!.safe === safest,
        ),
      );
      if (most === 0n) nothingTold++;
      if (telling.some(({ safe }) => safe !== safest)) safetyDecided++;
      checked++;
    }
    expect(checked).toBeGreaterThan(150);
    // Both cases the rule is there for have to occur.
    expect(nothingTold).toBeGreaterThan(0);
    expect(safetyDecided).toBeGreaterThan(0);
  });
});

describe('trade-corner', () => {
  it('opens a corner first', () => {
    const untouched = parseView(['.....', '.....', '.....'], 3);
    expect(guess('trade-corner', untouched, 0.99)).toBe(0);
  });

  it('takes the tile worth the most, which need not be the safest', () => {
    // Positions with too many layouts for the endgame search, so that the
    // choice is the trade's.
    let passedOver = 0;
    for (let seed = 0; seed < 150; seed++) {
      const view = randomPosition({ rows: 7, cols: 7, mines: 12 }, seed, 4);
      const solver = solve(view);
      if (solver.status !== 'ok' || solver.safe.length > 0) continue;
      if (solveCounted(view).layouts! <= BigInt(ENDGAME_MAX_LAYOUTS)) continue;
      const best = tradeTiles(view, solver)!;
      expect(guess('trade-corner', view, 0)).toBe(best[0]);
      expect(guess('trade-corner', view, 0.99)).toBe(best.at(-1));
      if (!safestTiles(view, solver).includes(best[0]!)) passedOver++;
    }
    expect(passedOver).toBeGreaterThan(5);
  });

  it('leaves the choice to the endgame search once few layouts are left', () => {
    // 28 layouts. The search finds a tile that wins more of them than either
    // the safest tile or the one the trade would take.
    const choice = endgameChoice(crowded, { prefer: [12] })!;
    expect(choice.tiles).not.toContain(12);
    expect(guess('trade-corner', crowded, 0)).toBe(choice.tiles[0]);
  });

  it('picks at random among tiles worth as much', () => {
    expect(guess('trade-corner', twoRows, 0)).toBe(2);
    expect(guess('trade-corner', twoRows, 0.99)).toBe(6);
  });

  it('plays by the progress rule when the solver ran out of budget', () => {
    const partial = solve(twoRows, { nodeBudget: 0 });
    const at = { view: twoRows, solver: partial, random: () => 0 };
    expect(POLICIES.get('trade-corner')!.guess(at)).toBe(
      POLICIES.get('progress-corner')!.guess(at),
    );
  });
});

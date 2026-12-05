import { describe, expect, it } from 'vitest';
import { toView } from '../game';
import type { BoardConfig, GameState } from '../types';
import { splitComponents } from './components';
import { buildFrontier } from './frontier';
import type { Frontier } from './frontier';
import { formatView } from './testing/ascii';
import { bruteForce } from './testing/oracle';
import { randomGame } from './testing/randomView';

/**
 * Checks a frontier against the true mine layout of the game it came from.
 * Returns how many tiles propagation decided.
 */
function checkAgainstTruth(game: GameState, result: Frontier): number {
  const where = `\n${formatView(toView(game)).join('\n')}\n`;
  expect(result.status, where).toBe('ok');

  for (const tile of result.safe) {
    expect(game.mineMask[tile], `safe ${tile}${where}`).toBe(0);
  }
  for (const tile of result.mines) {
    expect(game.mineMask[tile], `mine ${tile}${where}`).toBe(1);
  }

  // The reduced constraints must still hold for the real layout.
  const inConstraint = new Set<number>();
  for (const constraint of result.constraints) {
    let actual = 0;
    for (const v of constraint.vars) {
      actual += game.mineMask[v]!;
      inConstraint.add(v);
    }
    expect(actual, `constraint ${constraint.vars.join(',')}${where}`).toBe(
      constraint.count,
    );
    // Not trivial: propagation would have resolved it.
    expect(constraint.count).toBeGreaterThan(0);
    expect(constraint.count).toBeLessThan(constraint.vars.length);
  }

  // Every frontier tile is decided or still constrained, never both, and
  // nothing off the frontier is mentioned.
  const safe = new Set(result.safe);
  const mines = new Set(result.mines);
  result.frontier.forEach((flag, tile) => {
    const memberships =
      Number(safe.has(tile)) +
      Number(mines.has(tile)) +
      Number(inConstraint.has(tile));
    expect(memberships, `tile ${tile}${where}`).toBe(flag);
  });

  // Components partition exactly the constrained tiles and keep every
  // constraint.
  const components = splitComponents(result.constraints);
  const seen = new Set<number>();
  let constraintCount = 0;
  for (const component of components) {
    for (const tile of component.tiles) {
      expect(seen.has(tile), `tile ${tile} in two components${where}`).toBe(
        false,
      );
      seen.add(tile);
    }
    for (const constraint of component.constraints) {
      constraintCount++;
      let actual = 0;
      for (const position of constraint.vars) {
        actual += game.mineMask[component.tiles[position]!]!;
      }
      expect(actual, where).toBe(constraint.count);
    }
  }
  expect(seen).toEqual(inConstraint);
  expect(constraintCount).toBe(result.constraints.length);

  return result.safe.length + result.mines.length;
}

describe('propagation soundness', () => {
  it('agrees with the brute-force oracle on small boards', () => {
    const sizes: [number, number][] = [
      [1, 6],
      [2, 2],
      [2, 3],
      [3, 3],
      [3, 4],
      [4, 4],
      [4, 5],
    ];
    let views = 0;
    let decided = 0;
    let undecided = 0;
    for (const [rows, cols] of sizes) {
      const tiles = rows * cols;
      const maxMines = Math.max(1, Math.floor(tiles * 0.45));
      for (let mines = 1; mines <= maxMines; mines++) {
        const config: BoardConfig = { rows, cols, mines };
        for (let seed = 0; seed < 14; seed++) {
          const game = randomGame(config, seed * 7919 + tiles, 1 + (seed % 6));
          const view = toView(game);
          const result = buildFrontier(view);
          decided += checkAgainstTruth(game, result);
          undecided += result.constraints.length;

          const where = `\n${formatView(view).join('\n')}\n`;
          const oracle = bruteForce(view);
          expect(oracle.total > 0n, where).toBe(true);
          for (const tile of result.safe) {
            expect(oracle.mineCounts[tile], `safe ${tile}${where}`).toBe(0n);
          }
          for (const tile of result.mines) {
            expect(oracle.mineCounts[tile], `mine ${tile}${where}`).toBe(
              oracle.total,
            );
          }
          views++;
        }
      }
    }
    // Guard against the test passing because nothing was exercised.
    expect(views).toBeGreaterThan(300);
    expect(decided).toBeGreaterThan(300);
    expect(undecided).toBeGreaterThan(300);
  });

  it('holds against the true layout on expert boards', () => {
    const expert: BoardConfig = { rows: 16, cols: 30, mines: 99 };
    let decided = 0;
    for (let seed = 0; seed < 60; seed++) {
      const game = randomGame(expert, seed, 4 + (seed % 25));
      decided += checkAgainstTruth(game, buildFrontier(toView(game)));
    }
    expect(decided).toBeGreaterThan(500);
  });
});

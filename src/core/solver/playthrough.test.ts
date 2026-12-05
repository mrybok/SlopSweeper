import { describe, expect, it } from 'vitest';
import { tileCount } from '../board';
import { createGame, reveal, toView } from '../game';
import { CLOSED } from '../types';
import type { BoardConfig } from '../types';
import { solve } from './index';
import { formatView } from './testing/ascii';
import { randomGame } from './testing/randomView';

interface Tally {
  games: number;
  won: number;
  solves: number;
  partial: number;
  /** Positions in which the solver had to guess. */
  guesses: number;
  times: number[];
}

/**
 * Plays one game the way the solver would: open every tile it proves safe,
 * otherwise the least likely mine (the first such tile, so play is
 * deterministic). Every solve along the way is checked against the true
 * layout.
 */
function play(config: BoardConfig, seed: number, tally: Tally): void {
  const size = tileCount(config);
  let game = createGame(config, seed);
  tally.games++;
  while (game.status === 'ready' || game.status === 'playing') {
    const view = toView(game);
    const started = performance.now();
    const result = solve(view);
    tally.times.push(performance.now() - started);
    tally.solves++;

    const where = `seed ${seed}\n${formatView(view).join('\n')}\n`;
    expect(result.status, where).not.toBe('inconsistent');
    if (result.status === 'partial') tally.partial++;
    if (game.minesPlaced) {
      for (const tile of result.safe) {
        expect(game.mineMask[tile], `safe ${tile}, ${where}`).toBe(0);
      }
      for (const tile of result.mines) {
        expect(game.mineMask[tile], `mine ${tile}, ${where}`).toBe(1);
      }
    }

    if (result.safe.length > 0) {
      for (const tile of result.safe) game = reveal(game, tile);
      continue;
    }
    // A guess. After a partial solve the unknown tiles all rank equal.
    tally.guesses++;
    let best = -1;
    let bestRisk = Infinity;
    for (let tile = 0; tile < size; tile++) {
      if (view.cells[tile] !== CLOSED) continue;
      const p = result.probabilities[tile]!;
      const risk = Number.isNaN(p) ? 0.5 : p;
      if (risk < bestRisk) {
        best = tile;
        bestRisk = risk;
      }
    }
    game = reveal(game, best);
  }
  if (game.status === 'won') tally.won++;
}

function playMany(config: BoardConfig, games: number): Tally {
  const tally: Tally = {
    games: 0,
    won: 0,
    solves: 0,
    partial: 0,
    guesses: 0,
    times: [],
  };
  for (let seed = 1; seed <= games; seed++) play(config, seed, tally);
  return tally;
}

function percentile(times: number[], fraction: number): number {
  const sorted = Float64Array.from(times);
  sorted.sort();
  return sorted[
    Math.min(sorted.length - 1, Math.floor(sorted.length * fraction))
  ]!;
}

describe('solver-guided playthroughs', () => {
  // Measured on the development machine, 2026-12-05, 300 expert games (6289
  // solves): median 0.23 ms, 95th percentile 0.43 ms, worst 1.8 ms, nothing
  // partial, 114 games won. The limits below are loose on purpose; they are
  // there to catch a change of order of magnitude, not to benchmark.
  it('stays sound and fast on expert boards', () => {
    const tally = playMany({ rows: 16, cols: 30, mines: 99 }, 300);
    expect(tally.solves).toBeGreaterThan(3000);
    expect(tally.guesses).toBeGreaterThan(300);
    expect(tally.partial).toBeLessThan(tally.solves * 0.01);
    expect(percentile(tally.times, 0.95)).toBeLessThan(25);
    expect(percentile(tally.times, 1)).toBeLessThan(1000);
    // Play is deterministic, so this only moves when the solver's choices do.
    expect(tally.won / tally.games).toBeGreaterThan(0.3);
  });

  it('stays sound on beginner and intermediate boards', () => {
    const beginner = playMany({ rows: 9, cols: 9, mines: 10 }, 200);
    expect(beginner.partial).toBe(0);
    expect(beginner.won / beginner.games).toBeGreaterThan(0.8);

    const intermediate = playMany({ rows: 16, cols: 16, mines: 40 }, 100);
    expect(intermediate.partial).toBe(0);
    expect(intermediate.won / intermediate.games).toBeGreaterThan(0.65);
  });
});

describe('scattered positions', () => {
  // Random reveals leave lone numbers all over the board, which makes far
  // larger and more tangled components than play ever does.
  const expert: BoardConfig = { rows: 16, cols: 30, mines: 99 };

  function expectSound(seed: number, nodeBudget?: number): string {
    const game = randomGame(expert, seed, 5 + (seed % 90));
    const result = solve(
      toView(game),
      nodeBudget === undefined ? {} : { nodeBudget },
    );
    expect(result.status, `seed ${seed}`).not.toBe('inconsistent');
    for (const tile of result.safe) {
      expect(game.mineMask[tile], `seed ${seed}, safe ${tile}`).toBe(0);
    }
    for (const tile of result.mines) {
      expect(game.mineMask[tile], `seed ${seed}, mine ${tile}`).toBe(1);
    }
    // The expected number of mines is the number of mines.
    if (result.status === 'ok') {
      let expected = 0;
      for (const p of result.probabilities) {
        if (!Number.isNaN(p)) expected += p;
      }
      expect(expected, `seed ${seed}`).toBeCloseTo(expert.mines, 8);
    }
    return result.status;
  }

  it('are solved exactly within the default budget', () => {
    for (let seed = 0; seed < 100; seed++) {
      expect(expectSound(seed)).toBe('ok');
    }
  });

  it('fall back to sound partial results under a small budget', () => {
    let partial = 0;
    for (let seed = 0; seed < 100; seed++) {
      if (expectSound(seed, 300) === 'partial') partial++;
    }
    expect(partial).toBeGreaterThan(10);
    expect(partial).toBeLessThan(100);
  });
});

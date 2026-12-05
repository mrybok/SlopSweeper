import { describe, expect, it } from 'vitest';
import { createGame, reveal, toView } from '../src/core/game';
import { POLICIES } from '../src/core/policy';
import type { GuessPolicy } from '../src/core/policy';
import { solve } from '../src/core/solver';
import { CLOSED } from '../src/core/types';
import type { BoardConfig } from '../src/core/types';
import { playGame, playRange } from './play';

const EASY: BoardConfig = { rows: 9, cols: 9, mines: 10 };
const first = POLICIES.get('first')!.guess;
const random = POLICIES.get('random')!.guess;

/**
 * The same play written out without `playGame` or the policies: open what is
 * proven safe, otherwise the first tile of the lowest probability.
 */
function referenceWin(config: BoardConfig, seed: number): boolean {
  let game = createGame(config, seed);
  while (game.status === 'ready' || game.status === 'playing') {
    const view = toView(game);
    const result = solve(view);
    if (result.safe.length > 0) {
      for (const tile of result.safe) game = reveal(game, tile);
      continue;
    }
    let best = -1;
    let bestRisk = Infinity;
    view.cells.forEach((cell, tile) => {
      const risk = result.probabilities[tile]!;
      if (cell === CLOSED && risk < bestRisk) {
        best = tile;
        bestRisk = risk;
      }
    });
    game = reveal(game, best);
  }
  return game.status === 'won';
}

/** Opens the tile most likely to be a mine. */
const worst: GuessPolicy = ({ view, solver }) => {
  let chosen = -1;
  let risk = -1;
  view.cells.forEach((cell, tile) => {
    const p = solver.probabilities[tile]!;
    if (cell === CLOSED && p > risk) {
      chosen = tile;
      risk = p;
    }
  });
  return chosen;
};

/** After the first click tile 0 is open, so this is a mistake from then on. */
const stuck: GuessPolicy = () => 0;

function playStuck(): void {
  for (let seed = 1; seed <= 10; seed++) playGame(EASY, seed, stuck);
}

const wins = (policy: GuessPolicy): number =>
  playRange(EASY, policy, 1, 60).won.reduce((sum, won) => sum + won, 0);

describe('playGame', () => {
  it('plays the first policy as the reference loop does', () => {
    let won = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const record = playGame(EASY, seed, first);
      expect(record.won, `seed ${seed}`).toBe(referenceWin(EASY, seed));
      if (record.won) won++;
    }
    // Both outcomes have to occur for the comparison to mean anything.
    expect(won).toBeGreaterThan(30);
    expect(won).toBeLessThan(60);
  });

  it('asks the policy only when nothing is proven safe', () => {
    for (let seed = 1; seed <= 20; seed++) {
      let asked = 0;
      const watching: GuessPolicy = (position) => {
        if (asked === 0) {
          expect(position.view.cells.every((cell) => cell === CLOSED)).toBe(
            true,
          );
        }
        asked++;
        expect(position.solver.safe).toEqual([]);
        return first(position);
      };
      const record = playGame(EASY, seed, watching);
      expect(record.guesses).toBe(asked);
      expect(record.guesses).toBeGreaterThan(0);
      expect(record.solves).toBeGreaterThanOrEqual(record.guesses);
      expect(record.partial).toBe(0);
    }
  });

  it('gives the same game for the same seed, random policy included', () => {
    const seeds = Array.from({ length: 30 }, (_, index) => index + 1);
    const once = seeds.map((seed) => playGame(EASY, seed, random));
    const again = seeds.map((seed) => playGame(EASY, seed, random));
    expect(again).toEqual(once);
    // The random policy does make other choices than the first one.
    const plain = seeds.map((seed) => playGame(EASY, seed, first));
    expect(once).not.toEqual(plain);
  });

  it('loses more with a policy that opens the likeliest mine', () => {
    // Not all of them: many easy games need no guess after the first click.
    expect(wins(worst)).toBeLessThan(wins(first) - 5);
  });

  it('counts the solves that ran out of budget', () => {
    const record = playGame(EASY, 3, first, { nodeBudget: 0 });
    expect(record.partial).toBeGreaterThan(0);
    expect(record.partial).toBeLessThanOrEqual(record.solves);
  });

  it('rejects a tile that is not closed', () => {
    expect(playStuck).toThrow(/seed \d+: the policy chose tile 0, not closed/);
    expect(() => playGame(EASY, 1, () => -1)).toThrow(/tile -1/);
  });
});

describe('playRange', () => {
  it('holds one game per seed, in seed order', () => {
    const records = playRange(EASY, first, 5, 12);
    expect(records.won).toHaveLength(12);
    for (let game = 0; game < 12; game++) {
      const record = playGame(EASY, 5 + game, first);
      expect(records.won[game]).toBe(record.won ? 1 : 0);
      expect(records.guesses[game]).toBe(record.guesses);
      expect(records.solves[game]).toBe(record.solves);
      expect(records.partial[game]).toBe(record.partial);
    }
  });
});

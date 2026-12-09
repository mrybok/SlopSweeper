import { describe, expect, it } from 'vitest';
import { createGame, reveal, toView } from '../src/core/game';
import { POLICIES } from '../src/core/policy';
import type { GuessPolicy } from '../src/core/policy';
import { solve } from '../src/core/solver';
import { CLOSED } from '../src/core/types';
import type { BoardConfig } from '../src/core/types';
import { emptyRecords, fileRecords, playGame, playRange } from './play';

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

/** Plays as `first` and says its tile was picked among `among`. */
function sayingAmong(among: number): GuessPolicy {
  return (position) => {
    const tile = first(position);
    position.picked?.(tile, among);
    return tile;
  };
}

/** Plays as `first` and says it picked another tile among five. */
const setAside: GuessPolicy = (position) => {
  const tile = first(position);
  const other = position.view.cells.findIndex(
    (cell, index) => cell === CLOSED && index !== tile,
  );
  position.picked?.(other, 5);
  return tile;
};

/**
 * A policy for one game: at the first click it says it picked the last tile
 * among four and opens another; at its next guess it opens that last tile,
 * if still closed, without a word. Otherwise as `first`.
 */
function pickedEarlier(): { policy: GuessPolicy; opened: () => boolean } {
  let other = -1;
  let opened = false;
  const policy: GuessPolicy = (position) => {
    const { cells } = position.view;
    if (other === -1) {
      other = cells.length - 1;
      position.picked?.(other, 4);
      return first(position);
    }
    if (!opened && cells[other] === CLOSED) {
      opened = true;
      return other;
    }
    return first(position);
  };
  return { policy, opened: () => opened };
}

const wins = (policy: GuessPolicy): number =>
  playRange(EASY, 1, 60, policy).won.reduce((sum, won) => sum + won, 0);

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

  describe('counts the guesses left to chance', () => {
    it('as the picks among several tiles, and how many tiles', () => {
      for (let seed = 1; seed <= 20; seed++) {
        const record = playGame(EASY, seed, sayingAmong(3));
        expect(record.tied).toBe(record.guesses);
        expect(record.equals).toBe(3 * record.guesses);
      }
    });

    it('not a pick among one tile, nor a choice without a pick', () => {
      for (let seed = 1; seed <= 20; seed++) {
        expect(playGame(EASY, seed, sayingAmong(1))).toMatchObject({
          tied: 0,
          equals: 0,
        });
        expect(playGame(EASY, seed, first)).toMatchObject({
          tied: 0,
          equals: 0,
        });
      }
    });

    it('not a pick the policy then set aside for another tile', () => {
      const record = playGame(EASY, 1, setAside);
      expect(record.guesses).toBeGreaterThan(0);
      expect(record).toMatchObject({ tied: 0, equals: 0 });
    });

    it('not a pick made at an earlier guess', () => {
      let openedLater = 0;
      for (let seed = 1; seed <= 20; seed++) {
        const late = pickedEarlier();
        const record = playGame(EASY, seed, late.policy);
        expect(record, `seed ${seed}`).toMatchObject({ tied: 0, equals: 0 });
        if (late.opened()) openedLater++;
      }
      expect(openedLater).toBeGreaterThan(0);
    });

    it('with the registered policies: a random first click counts, a fixed one does not', () => {
      const corner = POLICIES.get('random-corner')!.guess;
      let tiedAfter = 0;
      for (let seed = 1; seed <= 30; seed++) {
        const free = playGame(EASY, seed, random);
        // The first click is a pick among all 81 tiles.
        expect(free.tied).toBeGreaterThanOrEqual(1);
        expect(free.equals).toBeGreaterThanOrEqual(81);
        const fixed = playGame(EASY, seed, corner);
        expect(fixed.tied).toBeLessThan(fixed.guesses);
        expect(fixed.equals).toBeGreaterThanOrEqual(2 * fixed.tied);
        tiedAfter += fixed.tied;
      }
      expect(tiedAfter).toBeGreaterThan(0);
    });
  });

  it('rejects a tile that is not closed', () => {
    expect(playStuck).toThrow(/seed \d+: the policy chose tile 0, not closed/);
    expect(() => playGame(EASY, 1, () => -1)).toThrow(/tile -1/);
  });
});

describe('the rule of the first click', () => {
  it('is the tile rule unless another is named', () => {
    for (let seed = 1; seed <= 20; seed++) {
      expect(playGame(EASY, seed, random, {}, 'tile')).toEqual(
        playGame(EASY, seed, random),
      );
    }
  });

  it('opens an area with the first click under the area rule, which wins more games', () => {
    let tile = 0;
    let area = 0;
    for (let seed = 1; seed <= 150; seed++) {
      if (playGame(EASY, seed, first).won) tile++;
      const record = playGame(EASY, seed, first, {}, 'area');
      if (record.won) area++;
      // Same seed, same policy: the same game.
      expect(playGame(EASY, seed, first, {}, 'area')).toEqual(record);
    }
    expect(area).toBeGreaterThan(tile);
  });

  it('reaches every game of a range', () => {
    const records = playRange(EASY, 5, 12, random, {}, 'area');
    for (let game = 0; game < 12; game++) {
      const record = playGame(EASY, 5 + game, random, {}, 'area');
      expect(records.won[game]).toBe(record.won ? 1 : 0);
      expect(records.guesses[game]).toBe(record.guesses);
    }
  });
});

describe('playRange', () => {
  it('holds one game per seed, in seed order', () => {
    const records = playRange(EASY, 5, 12, random);
    expect(records.won).toHaveLength(12);
    for (let game = 0; game < 12; game++) {
      const record = playGame(EASY, 5 + game, random);
      expect(records.won[game]).toBe(record.won ? 1 : 0);
      expect(records.guesses[game]).toBe(record.guesses);
      expect(records.tied[game]).toBe(record.tied);
      expect(records.equals[game]).toBe(record.equals);
      expect(records.solves[game]).toBe(record.solves);
      expect(records.partial[game]).toBe(record.partial);
    }
  });
});

describe('fileRecords', () => {
  it('puts every counter of a run where its games belong', () => {
    const all = playRange(EASY, 5, 12, random);
    const target = emptyRecords(12);
    // The second half first, as workers may finish in any order.
    fileRecords(target, playRange(EASY, 11, 6, random), 6);
    fileRecords(target, playRange(EASY, 5, 6, random), 0);
    expect(target).toEqual(all);
  });
});

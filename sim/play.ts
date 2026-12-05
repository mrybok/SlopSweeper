import { createGame, reveal, toView } from '../src/core/game';
import type { GuessPolicy } from '../src/core/policy';
import { createRng } from '../src/core/rng';
import { solve } from '../src/core/solver';
import type { SolveOptions } from '../src/core/solver';
import { CLOSED } from '../src/core/types';
import type { BoardConfig } from '../src/core/types';

export interface GameRecord {
  won: boolean;
  /** Tiles opened on the policy's choice, the first click included. */
  guesses: number;
  solves: number;
  /** Solves that ran out of budget. */
  partial: number;
}

/**
 * Plays one game to its end: every tile the solver proves safe is opened,
 * and when there is none the policy chooses. The same config, seed and
 * policy always give the same game.
 */
export function playGame(
  config: BoardConfig,
  seed: number,
  policy: GuessPolicy,
  options: SolveOptions = {},
): GameRecord {
  // The policy's own stream, kept apart from the one that places the mines.
  const random = createRng((seed ^ 0x9e3779b9) >>> 0);
  const record: GameRecord = { won: false, guesses: 0, solves: 0, partial: 0 };
  let game = createGame(config, seed);
  while (game.status === 'ready' || game.status === 'playing') {
    const view = toView(game);
    const solver = solve(view, options);
    record.solves++;
    if (solver.status === 'inconsistent') {
      throw new Error(`seed ${seed}: the solver found the position impossible`);
    }
    if (solver.status === 'partial') record.partial++;

    if (solver.safe.length > 0) {
      for (const tile of solver.safe) game = reveal(game, tile);
      continue;
    }
    const tile = policy({ view, solver, random });
    if (view.cells[tile] !== CLOSED) {
      throw new Error(
        `seed ${seed}: the policy chose tile ${tile}, not closed`,
      );
    }
    record.guesses++;
    game = reveal(game, tile);
  }
  record.won = game.status === 'won';
  return record;
}

/** The records of a run of games, one entry per game. */
export interface RangeRecords {
  won: Uint8Array;
  guesses: Uint16Array;
  solves: Uint16Array;
  partial: Uint16Array;
}

export function emptyRecords(games: number): RangeRecords {
  return {
    won: new Uint8Array(games),
    guesses: new Uint16Array(games),
    solves: new Uint16Array(games),
    partial: new Uint16Array(games),
  };
}

/** Plays the games with seeds `firstSeed` to `firstSeed + count - 1`. */
export function playRange(
  config: BoardConfig,
  policy: GuessPolicy,
  firstSeed: number,
  count: number,
  options: SolveOptions = {},
): RangeRecords {
  const records = emptyRecords(count);
  for (let game = 0; game < count; game++) {
    const record = playGame(config, firstSeed + game, policy, options);
    records.won[game] = record.won ? 1 : 0;
    records.guesses[game] = record.guesses;
    records.solves[game] = record.solves;
    records.partial[game] = record.partial;
  }
  return records;
}

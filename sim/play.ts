import { createGame, isActive, reveal, toView } from '../src/core/game';
import type { GuessPolicy } from '../src/core/policy';
import { createRng } from '../src/core/rng';
import { solve } from '../src/core/solver';
import type { SolveOptions } from '../src/core/solver';
import { CLOSED } from '../src/core/types';
import type { BoardConfig, StartRule } from '../src/core/types';

export interface GameRecord {
  won: boolean;
  /** Tiles opened on the policy's choice, the first click included. */
  guesses: number;
  /**
   * Guesses left to chance: the policy held several tiles equal and the
   * tile opened is the one it picked among them at random.
   */
  tied: number;
  /** How many tiles those picks were made among, added up. */
  equals: number;
  solves: number;
  /** Solves that ran out of budget. */
  partial: number;
}

/**
 * Plays one game to its end: every tile the solver proves safe is opened,
 * and when there is none the policy chooses. The same config, seed, policy
 * and rule of the first click always give the same game.
 */
export function playGame(
  config: BoardConfig,
  seed: number,
  policy: GuessPolicy,
  options: SolveOptions = {},
  start: StartRule = 'tile',
): GameRecord {
  // The policy's own stream, kept apart from the one that places the mines.
  const random = createRng((seed ^ 0x9e3779b9) >>> 0);
  const record: GameRecord = {
    won: false,
    guesses: 0,
    tied: 0,
    equals: 0,
    solves: 0,
    partial: 0,
  };
  // The last random pick of the policy at the guess in hand.
  const pick = { tile: -1, among: 0 };
  const picked = (tile: number, among: number): void => {
    pick.tile = tile;
    pick.among = among;
  };
  let game = createGame(config, seed, start);
  while (isActive(game.status)) {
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
    pick.among = 0;
    const tile = policy({ view, solver, random, picked });
    if (view.cells[tile] !== CLOSED) {
      throw new Error(
        `seed ${seed}: the policy chose tile ${tile}, not closed`,
      );
    }
    record.guesses++;
    // A pick that the policy then set aside for another tile (as the endgame
    // search does) settled nothing.
    if (pick.among > 1 && pick.tile === tile) {
      record.tied++;
      record.equals += pick.among;
    }
    game = reveal(game, tile);
  }
  record.won = game.status === 'won';
  return record;
}

/**
 * The records of a run of games, one entry per game: a `GameRecord` field by
 * field. A new counter is added to the two and to `emptyRecords`; filing and
 * copying go by the fields that are there.
 */
export interface RangeRecords {
  won: Uint8Array;
  guesses: Uint16Array;
  tied: Uint16Array;
  equals: Uint32Array;
  solves: Uint16Array;
  partial: Uint16Array;
}

export function emptyRecords(games: number): RangeRecords {
  return {
    won: new Uint8Array(games),
    guesses: new Uint16Array(games),
    tied: new Uint16Array(games),
    equals: new Uint32Array(games),
    solves: new Uint16Array(games),
    partial: new Uint16Array(games),
  };
}

const FIELDS = Object.keys(emptyRecords(0)) as (keyof RangeRecords)[];

/** Puts the records of a run into `target`, from game `offset` on. */
export function fileRecords(
  target: RangeRecords,
  part: RangeRecords,
  offset: number,
): void {
  for (const field of FIELDS) target[field].set(part[field], offset);
}

/** Plays the games with seeds `firstSeed` to `firstSeed + count - 1`. */
export function playRange(
  config: BoardConfig,
  firstSeed: number,
  count: number,
  policy: GuessPolicy,
  options: SolveOptions = {},
  start: StartRule = 'tile',
): RangeRecords {
  const records = emptyRecords(count);
  for (let game = 0; game < count; game++) {
    const record = playGame(config, firstSeed + game, policy, options, start);
    // `won` is kept as 1 or 0.
    for (const field of FIELDS) records[field][game] = Number(record[field]);
  }
  return records;
}

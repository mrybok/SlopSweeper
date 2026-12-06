import { browserStorage } from './bestTimes';
import type { StorageLike } from './bestTimes';

/**
 * How many games the player has won and lost, kept in one `localStorage`
 * entry as a JSON object of `timeKey → { won, lost }`: per board, per level
 * of solver help and per games with a hint or without, as the best times
 * are. Only that entry is ever touched: the origin may be shared with other
 * pages.
 */
export const RESULTS_STORAGE_KEY = 'websweeper:results:v1';

/** Games finished on one board at one level of solver help, with or without hints. */
export interface Tally {
  readonly won: number;
  readonly lost: number;
}

export const NO_GAMES: Tally = { won: 0, lost: 0 };

/** The share of the games that were won, from 0 to 1; `null` of no games. */
export function winRate(tally: Tally): number | null {
  const games = tally.won + tally.lost;
  return games === 0 ? null : tally.won / games;
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

/** Anything missing, unreadable or malformed reads as "no games yet". */
function read(storage: StorageLike | null): Map<string, Tally> {
  const tallies = new Map<string, Tally>();
  if (storage === null) return tallies;
  try {
    const parsed: unknown = JSON.parse(
      storage.getItem(RESULTS_STORAGE_KEY) ?? '{}',
    );
    if (typeof parsed !== 'object' || parsed === null) return tallies;
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value !== 'object' || value === null) continue;
      const { won, lost } = value as Record<string, unknown>;
      if (isCount(won) && isCount(lost) && won + lost > 0) {
        tallies.set(key, { won, lost });
      }
    }
  } catch {
    // Corrupt JSON or storage that throws on access.
  }
  return tallies;
}

function write(storage: StorageLike | null, tallies: Map<string, Tally>): void {
  if (storage === null) return;
  try {
    if (tallies.size === 0) {
      storage.removeItem(RESULTS_STORAGE_KEY);
    } else {
      storage.setItem(
        RESULTS_STORAGE_KEY,
        JSON.stringify(Object.fromEntries(tallies)),
      );
    }
  } catch {
    // Full or blocked storage: the game is simply not counted.
  }
}

export function getTally(
  key: string,
  storage: StorageLike | null = browserStorage(),
): Tally {
  return read(storage).get(key) ?? NO_GAMES;
}

/** Counts a finished game. Returns the tally with that game in it. */
export function recordResult(
  key: string,
  won: boolean,
  storage: StorageLike | null = browserStorage(),
): Tally {
  const tallies = read(storage);
  const before = tallies.get(key) ?? NO_GAMES;
  const tally = won
    ? { won: before.won + 1, lost: before.lost }
    : { won: before.won, lost: before.lost + 1 };
  tallies.set(key, tally);
  write(storage, tallies);
  return tally;
}

/** Forgets the games kept under one key and leaves the others alone. */
export function resetTally(
  key: string,
  storage: StorageLike | null = browserStorage(),
): void {
  const tallies = read(storage);
  if (tallies.delete(key)) write(storage, tallies);
}

/** Forgets every game won and lost. No other entry of the storage is touched. */
export function clearResults(
  storage: StorageLike | null = browserStorage(),
): void {
  try {
    storage?.removeItem(RESULTS_STORAGE_KEY);
  } catch {
    // Blocked storage: there was nothing to keep in it either.
  }
}

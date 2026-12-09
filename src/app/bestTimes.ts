import {
  browserStorage,
  readRecords,
  removeItem,
  writeRecords,
} from './storage';
import type { StorageLike } from './storage';

/**
 * Best times, kept in one `localStorage` entry as a JSON object of
 * `boardKey → milliseconds`. Only that entry is ever touched: the origin
 * may be shared with other pages (every project on `*.github.io` shares one).
 */
export const BEST_TIMES_STORAGE_KEY = 'websweeper:bestTimes:v1';

/** A time is a number of milliseconds; anything else is left out. */
function parseTime(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value
    : null;
}

function read(storage: StorageLike | null): Map<string, number> {
  return readRecords(storage, BEST_TIMES_STORAGE_KEY, parseTime);
}

export function getBestTime(
  key: string,
  storage: StorageLike | null = browserStorage(),
): number | null {
  return read(storage).get(key) ?? null;
}

/** Records a winning time. `best` is the best time after recording it. */
export function recordTime(
  key: string,
  ms: number,
  storage: StorageLike | null = browserStorage(),
): { best: number; isNewBest: boolean } {
  const times = read(storage);
  const previous = times.get(key);
  if (previous !== undefined && previous <= ms) {
    return { best: previous, isNewBest: false };
  }
  times.set(key, ms);
  writeRecords(storage, BEST_TIMES_STORAGE_KEY, times);
  return { best: ms, isNewBest: true };
}

/** Forgets the best time of one board and leaves the others alone. */
export function resetBestTime(
  key: string,
  storage: StorageLike | null = browserStorage(),
): void {
  const times = read(storage);
  if (times.delete(key)) writeRecords(storage, BEST_TIMES_STORAGE_KEY, times);
}

/** Forgets every best time. No other entry of the storage is touched. */
export function clearBestTimes(
  storage: StorageLike | null = browserStorage(),
): void {
  removeItem(storage, BEST_TIMES_STORAGE_KEY);
}

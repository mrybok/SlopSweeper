/**
 * Best times, kept in one `localStorage` entry as a JSON object of
 * `bestTimeKey → milliseconds`. Only that entry is ever touched: the origin
 * may be shared with other pages (every project on `*.github.io` shares one).
 */
export const STORAGE_KEY = 'websweeper:bestTimes:v1';

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** `localStorage`, or `null` where it is missing or blocked. */
export function browserStorage(): StorageLike | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** Anything missing, unreadable or malformed reads as "no times yet". */
function read(storage: StorageLike | null): Map<string, number> {
  const times = new Map<string, number>();
  if (storage === null) return times;
  try {
    const parsed: unknown = JSON.parse(storage.getItem(STORAGE_KEY) ?? '{}');
    if (typeof parsed !== 'object' || parsed === null) return times;
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
        times.set(key, value);
      }
    }
  } catch {
    // Corrupt JSON or storage that throws on access.
  }
  return times;
}

function write(storage: StorageLike | null, times: Map<string, number>): void {
  if (storage === null) return;
  try {
    if (times.size === 0) {
      storage.removeItem(STORAGE_KEY);
    } else {
      storage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(times)));
    }
  } catch {
    // Full or blocked storage: the time is simply not kept.
  }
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
  write(storage, times);
  return { best: ms, isNewBest: true };
}

/** Forgets the best time of one board and leaves the others alone. */
export function resetBestTime(
  key: string,
  storage: StorageLike | null = browserStorage(),
): void {
  const times = read(storage);
  if (times.delete(key)) write(storage, times);
}

/** Forgets every best time. No other entry of the storage is touched. */
export function clearBestTimes(
  storage: StorageLike | null = browserStorage(),
): void {
  try {
    storage?.removeItem(STORAGE_KEY);
  } catch {
    // Blocked storage: there was nothing to keep in it either.
  }
}

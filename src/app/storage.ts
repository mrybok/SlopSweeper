/**
 * What the app remembers between visits is kept in `localStorage`, each
 * thing under a key of its own (`websweeper:...:v1`). Only those entries
 * are ever touched, and never `clear()`: the origin is shared with other
 * pages (every project on `*.github.io` shares one).
 *
 * Everything here takes the storage as an argument, `null` for none, and
 * never throws: storage that is missing, blocked or full reads as nothing
 * remembered, and what is written to it lasts for this visit only.
 */
export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** `localStorage`, or `null` where it is missing or blocked. */
export function browserStorage(): StorageLike | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** The text kept under `key`; `null` when there is none or it cannot be read. */
export function readItem(
  storage: StorageLike | null,
  key: string,
): string | null {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

export function writeItem(
  storage: StorageLike | null,
  key: string,
  value: string,
): void {
  try {
    storage?.setItem(key, value);
  } catch {
    // Full or blocked storage: the value lasts for this visit only.
  }
}

export function removeItem(storage: StorageLike | null, key: string): void {
  try {
    storage?.removeItem(key);
  } catch {
    // Blocked storage: there was nothing to keep in it either.
  }
}

/** The JSON kept under `key`; `null` when there is none or it is unreadable. */
export function readJson(storage: StorageLike | null, key: string): unknown {
  const text = readItem(storage, key);
  if (text === null) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

/**
 * A setting that is one of a few values, kept as the value itself: the one
 * remembered under `key`, or `fallback` when there is none or `is` does not
 * know it.
 */
export function loadChoice<T extends string>(
  storage: StorageLike | null,
  key: string,
  is: (value: unknown) => value is T,
  fallback: T,
): T {
  const stored = readItem(storage, key);
  return is(stored) ? stored : fallback;
}

/**
 * Records kept in one entry as a JSON object of `name → value`. `parse`
 * gives the value of an entry, or `null` for one that is malformed, which
 * is then left out. Anything missing or unreadable reads as no records.
 */
export function readRecords<T>(
  storage: StorageLike | null,
  key: string,
  parse: (value: unknown) => T | null,
): Map<string, T> {
  const records = new Map<string, T>();
  const stored = readJson(storage, key);
  if (typeof stored !== 'object' || stored === null) return records;
  for (const [name, value] of Object.entries(stored)) {
    const record = parse(value);
    if (record !== null) records.set(name, record);
  }
  return records;
}

/** Writes the records back; with none left, the entry is removed. */
export function writeRecords<T>(
  storage: StorageLike | null,
  key: string,
  records: ReadonlyMap<string, T>,
): void {
  if (records.size === 0) removeItem(storage, key);
  else writeItem(storage, key, JSON.stringify(Object.fromEntries(records)));
}

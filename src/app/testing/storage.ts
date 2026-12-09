import type { StorageLike } from '../bestTimes';

/** Storage in memory, with the entries it holds for a test to look at. */
export function memoryStore(initial: Record<string, string> = {}): {
  storage: StorageLike;
  items: Map<string, string>;
} {
  const items = new Map(Object.entries(initial));
  const storage: StorageLike = {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      items.set(key, value);
    },
    removeItem: (key) => {
      items.delete(key);
    },
  };
  return { storage, items };
}

/** Storage in memory, holding `initial` to begin with. */
export function memoryStorage(
  initial: Record<string, string> = {},
): StorageLike {
  return memoryStore(initial).storage;
}

/** Storage as a browser that blocks it gives it: every call throws. */
export const blockedStorage: StorageLike = {
  getItem: () => {
    throw new Error('blocked');
  },
  setItem: () => {
    throw new Error('blocked');
  },
  removeItem: () => {
    throw new Error('blocked');
  },
};

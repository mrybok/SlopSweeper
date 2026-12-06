import { describe, expect, it } from 'vitest';
import {
  clearBestTimes,
  getBestTime,
  recordTime,
  resetBestTime,
  STORAGE_KEY,
} from './bestTimes';
import type { StorageLike } from './bestTimes';

/** In-memory storage that also records which keys were touched. */
function memoryStorage(initial: Record<string, string> = {}) {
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
  return { items, storage };
}

describe('best times', () => {
  it('starts empty', () => {
    const { storage } = memoryStorage();
    expect(getBestTime('9x9x10', storage)).toBeNull();
  });

  it('records the first win as a new best', () => {
    const { storage, items } = memoryStorage();
    expect(recordTime('9x9x10', 42_000, storage)).toEqual({
      best: 42_000,
      isNewBest: true,
    });
    expect(getBestTime('9x9x10', storage)).toBe(42_000);
    expect(JSON.parse(items.get(STORAGE_KEY)!)).toEqual({ '9x9x10': 42_000 });
  });

  it('keeps the better time', () => {
    const { storage } = memoryStorage();
    recordTime('9x9x10', 42_000, storage);
    expect(recordTime('9x9x10', 50_000, storage)).toEqual({
      best: 42_000,
      isNewBest: false,
    });
    expect(recordTime('9x9x10', 42_000, storage).isNewBest).toBe(false);
    expect(recordTime('9x9x10', 30_000, storage)).toEqual({
      best: 30_000,
      isNewBest: true,
    });
    expect(getBestTime('9x9x10', storage)).toBe(30_000);
  });

  it('keeps boards apart and resets only the one asked for', () => {
    const { storage, items } = memoryStorage({ unrelated: 'keep me' });
    recordTime('9x9x10', 42_000, storage);
    recordTime('16x16x40', 200_000, storage);
    resetBestTime('9x9x10', storage);
    expect(getBestTime('9x9x10', storage)).toBeNull();
    expect(getBestTime('16x16x40', storage)).toBe(200_000);

    resetBestTime('16x16x40', storage);
    resetBestTime('never recorded', storage);
    expect(getBestTime('16x16x40', storage)).toBeNull();
    // Nothing else stored under the origin is touched.
    expect([...items]).toEqual([['unrelated', 'keep me']]);
  });

  it('treats corrupt or foreign content as empty', () => {
    for (const content of ['not json', '[1, 2]', 'null', '"text"', '42']) {
      const { storage } = memoryStorage({ [STORAGE_KEY]: content });
      expect(getBestTime('9x9x10', storage), content).toBeNull();
      expect(recordTime('9x9x10', 5000, storage).isNewBest, content).toBe(true);
      expect(getBestTime('9x9x10', storage), content).toBe(5000);
    }
  });

  it('ignores entries that are not usable times', () => {
    const { storage } = memoryStorage({
      [STORAGE_KEY]: JSON.stringify({ a: 'fast', b: -1, c: null, d: 7000 }),
    });
    expect(getBestTime('a', storage)).toBeNull();
    expect(getBestTime('b', storage)).toBeNull();
    expect(getBestTime('c', storage)).toBeNull();
    expect(getBestTime('d', storage)).toBe(7000);
  });

  it('forgets every time at once, and nothing else', () => {
    const { storage, items } = memoryStorage({ unrelated: 'keep me' });
    recordTime('9x9x10', 42_000, storage);
    recordTime('16x16x40:off+hint+area', 200_000, storage);
    clearBestTimes(storage);
    expect(getBestTime('9x9x10', storage)).toBeNull();
    expect(getBestTime('16x16x40:off+hint+area', storage)).toBeNull();
    expect([...items]).toEqual([['unrelated', 'keep me']]);

    // With no time kept there is nothing to forget.
    clearBestTimes(storage);
    expect([...items]).toEqual([['unrelated', 'keep me']]);
  });

  it('works without storage, or with storage that throws', () => {
    expect(getBestTime('9x9x10', null)).toBeNull();
    expect(recordTime('9x9x10', 1000, null)).toEqual({
      best: 1000,
      isNewBest: true,
    });
    resetBestTime('9x9x10', null);
    clearBestTimes(null);

    const broken: StorageLike = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('full');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    };
    expect(getBestTime('9x9x10', broken)).toBeNull();
    expect(recordTime('9x9x10', 1000, broken).isNewBest).toBe(true);
    expect(() => resetBestTime('9x9x10', broken)).not.toThrow();
    expect(() => clearBestTimes(broken)).not.toThrow();
  });
});

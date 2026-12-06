import { describe, expect, it } from 'vitest';
import type { StorageLike } from './bestTimes';
import {
  clearResults,
  getTally,
  NO_GAMES,
  recordResult,
  resetTally,
  RESULTS_STORAGE_KEY,
  winRate,
} from './results';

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

describe('winRate', () => {
  it('is the share of games won', () => {
    expect(winRate({ won: 3, lost: 1 })).toBe(0.75);
    expect(winRate({ won: 0, lost: 4 })).toBe(0);
    expect(winRate({ won: 2, lost: 0 })).toBe(1);
  });

  it('is nothing of no games', () => {
    expect(winRate(NO_GAMES)).toBeNull();
  });
});

describe('results', () => {
  it('starts with no games', () => {
    const { storage } = memoryStorage();
    expect(getTally('9x9x10', storage)).toEqual({ won: 0, lost: 0 });
  });

  it('counts wins and losses, and returns the tally so far', () => {
    const { storage, items } = memoryStorage();
    expect(recordResult('9x9x10', true, storage)).toEqual({ won: 1, lost: 0 });
    expect(recordResult('9x9x10', false, storage)).toEqual({
      won: 1,
      lost: 1,
    });
    expect(recordResult('9x9x10', false, storage)).toEqual({
      won: 1,
      lost: 2,
    });
    expect(getTally('9x9x10', storage)).toEqual({ won: 1, lost: 2 });
    expect(JSON.parse(items.get(RESULTS_STORAGE_KEY)!)).toEqual({
      '9x9x10': { won: 1, lost: 2 },
    });
  });

  it('keeps each key apart', () => {
    const { storage } = memoryStorage();
    recordResult('9x9x10', true, storage);
    recordResult('9x9x10:off', false, storage);
    recordResult('16x16x40', false, storage);
    expect(getTally('9x9x10', storage)).toEqual({ won: 1, lost: 0 });
    expect(getTally('9x9x10:off', storage)).toEqual({ won: 0, lost: 1 });
    expect(getTally('16x16x40', storage)).toEqual({ won: 0, lost: 1 });
  });

  it('forgets one key and leaves the others, and its entry when empty', () => {
    const { storage, items } = memoryStorage();
    recordResult('9x9x10', true, storage);
    recordResult('16x16x40', false, storage);
    resetTally('9x9x10', storage);
    expect(getTally('9x9x10', storage)).toEqual(NO_GAMES);
    expect(getTally('16x16x40', storage)).toEqual({ won: 0, lost: 1 });
    resetTally('16x16x40', storage);
    expect(items.has(RESULTS_STORAGE_KEY)).toBe(false);
  });

  it('touches no other entry of the storage', () => {
    const { storage, items } = memoryStorage({ other: 'kept' });
    recordResult('9x9x10', true, storage);
    resetTally('9x9x10', storage);
    expect([...items]).toEqual([['other', 'kept']]);
  });

  it('reads anything malformed as no games', () => {
    for (const stored of [
      'not json',
      'null',
      '[1, 2]',
      '{"9x9x10": 3}',
      '{"9x9x10": {"won": -1, "lost": 2}}',
      '{"9x9x10": {"won": 1.5, "lost": 2}}',
      '{"9x9x10": {"won": "1", "lost": 2}}',
      '{"9x9x10": {"won": 1}}',
    ]) {
      const { storage } = memoryStorage({ [RESULTS_STORAGE_KEY]: stored });
      expect(getTally('9x9x10', storage)).toEqual(NO_GAMES);
      // And goes on counting from there.
      expect(recordResult('9x9x10', true, storage)).toEqual({
        won: 1,
        lost: 0,
      });
    }
  });

  it('keeps the good entries beside a bad one', () => {
    const { storage } = memoryStorage({
      [RESULTS_STORAGE_KEY]:
        '{"9x9x10": {"won": 2, "lost": 3}, "16x16x40": "bad"}',
    });
    expect(getTally('9x9x10', storage)).toEqual({ won: 2, lost: 3 });
    expect(getTally('16x16x40', storage)).toEqual(NO_GAMES);
  });

  it('forgets every game at once, and nothing else', () => {
    const { storage, items } = memoryStorage({ unrelated: 'keep me' });
    recordResult('9x9x10', true, storage);
    recordResult('16x16x40:off+hint+area', false, storage);
    clearResults(storage);
    expect(getTally('9x9x10', storage)).toEqual(NO_GAMES);
    expect(getTally('16x16x40:off+hint+area', storage)).toEqual(NO_GAMES);
    expect([...items]).toEqual([['unrelated', 'keep me']]);
  });

  it('works without storage, and with storage that throws', () => {
    expect(getTally('9x9x10', null)).toEqual(NO_GAMES);
    expect(recordResult('9x9x10', true, null)).toEqual({ won: 1, lost: 0 });
    resetTally('9x9x10', null);
    clearResults(null);

    const broken: StorageLike = {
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
    expect(getTally('9x9x10', broken)).toEqual(NO_GAMES);
    expect(recordResult('9x9x10', false, broken)).toEqual({ won: 0, lost: 1 });
    resetTally('9x9x10', broken);
    expect(() => clearResults(broken)).not.toThrow();
  });
});

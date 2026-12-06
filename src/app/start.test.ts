import { describe, expect, it } from 'vitest';
import { START_RULES } from '../core/types';
import type { StorageLike } from './bestTimes';
import {
  DEFAULT_START,
  isStartRule,
  loadStart,
  saveStart,
  START_DESCRIPTIONS,
  START_LABELS,
  START_STORAGE_KEY,
} from './start';

function memoryStorage(initial?: string): StorageLike {
  const items = new Map<string, string>();
  if (initial !== undefined) items.set(START_STORAGE_KEY, initial);
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      items.set(key, value);
    },
    removeItem: (key) => {
      items.delete(key);
    },
  };
}

const blocked: StorageLike = {
  getItem: () => {
    throw new Error('blocked');
  },
  setItem: () => {
    throw new Error('blocked');
  },
  removeItem: () => {},
};

describe('the rule of the first click', () => {
  it('protects the first tile alone until the player chooses', () => {
    // The rule the game always had, and the one its figures were measured by.
    expect(DEFAULT_START).toBe('tile');
    expect(loadStart(memoryStorage())).toBe('tile');
  });

  it('has a name and a description for every rule', () => {
    for (const rule of START_RULES) {
      expect(START_LABELS[rule]).not.toBe('');
      expect(START_DESCRIPTIONS[rule]).not.toBe('');
    }
    expect(new Set(Object.values(START_LABELS)).size).toBe(START_RULES.length);
  });

  it('recognises only the names of the rules', () => {
    expect(isStartRule('tile')).toBe(true);
    expect(isStartRule('area')).toBe(true);
    expect(isStartRule('Area')).toBe(false);
    expect(isStartRule('')).toBe(false);
    expect(isStartRule(null)).toBe(false);
    expect(isStartRule(9)).toBe(false);
  });

  it('reads back what was saved', () => {
    const storage = memoryStorage();
    saveStart('area', storage);
    expect(storage.getItem(START_STORAGE_KEY)).toBe('area');
    expect(loadStart(storage)).toBe('area');
    saveStart('tile', storage);
    expect(loadStart(storage)).toBe('tile');
  });

  it('falls back to the default', () => {
    expect(loadStart(memoryStorage('zero'))).toBe('tile');
    expect(loadStart(memoryStorage(''))).toBe('tile');
    expect(loadStart(null)).toBe('tile');
    expect(loadStart(blocked)).toBe('tile');
  });

  it('survives storage that cannot be written', () => {
    expect(() => saveStart('area', blocked)).not.toThrow();
    expect(() => saveStart('area', null)).not.toThrow();
  });
});

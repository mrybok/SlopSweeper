import { describe, expect, it } from 'vitest';
import {
  ASSIST_LABELS,
  ASSIST_LEVELS,
  ASSIST_STORAGE_KEY,
  assistAtLeast,
  DEFAULT_ASSIST,
  higherAssist,
  isAssistLevel,
  loadAssist,
  saveAssist,
  timeKey,
} from './assist';
import type { StorageLike } from './bestTimes';
import { MODES } from './modes';

function memoryStorage(initial: Record<string, string> = {}): StorageLike {
  const items = new Map(Object.entries(initial));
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

const throwingStorage: StorageLike = {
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

describe('assist levels', () => {
  it('run from no help to full help, and full help is the default', () => {
    expect(ASSIST_LEVELS).toEqual([
      'off',
      'shading',
      'percentages',
      'auto-flag',
    ]);
    expect(DEFAULT_ASSIST).toBe('auto-flag');
    for (const level of ASSIST_LEVELS) {
      expect(ASSIST_LABELS[level]).not.toBe('');
    }
  });

  it('compares levels by how much they show', () => {
    expect(assistAtLeast('percentages', 'shading')).toBe(true);
    expect(assistAtLeast('shading', 'shading')).toBe(true);
    expect(assistAtLeast('off', 'shading')).toBe(false);
    expect(assistAtLeast('percentages', 'auto-flag')).toBe(false);
    expect(higherAssist('off', 'percentages')).toBe('percentages');
    expect(higherAssist('auto-flag', 'shading')).toBe('auto-flag');
    expect(higherAssist('shading', 'shading')).toBe('shading');
  });

  it('recognises only the level names', () => {
    expect(isAssistLevel('off')).toBe(true);
    expect(isAssistLevel('auto-flag')).toBe(true);
    expect(isAssistLevel('Off')).toBe(false);
    expect(isAssistLevel('')).toBe(false);
    expect(isAssistLevel(null)).toBe(false);
    expect(isAssistLevel(3)).toBe(false);
  });
});

describe('timeKey', () => {
  it('keeps full help on the bare board key, as before levels existed', () => {
    expect(timeKey(MODES.easy, 'auto-flag')).toBe('9x9x10');
  });

  it('gives every other level a key of its own', () => {
    expect(timeKey(MODES.easy, 'off')).toBe('9x9x10:off');
    expect(timeKey(MODES.easy, 'shading')).toBe('9x9x10:shading');
    expect(timeKey(MODES.easy, 'percentages')).toBe('9x9x10:percentages');
  });

  it('gives games with a hint a key of their own, at every level', () => {
    expect(timeKey(MODES.easy, 'auto-flag', true)).toBe('9x9x10+hint');
    expect(timeKey(MODES.easy, 'shading', true)).toBe('9x9x10:shading+hint');
    // Without one, the key is what it was before hints were told apart.
    expect(timeKey(MODES.easy, 'auto-flag', false)).toBe('9x9x10');
    expect(timeKey(MODES.easy, 'shading', false)).toBe('9x9x10:shading');
  });

  it('gives games whose first click keeps an area clear a key of their own', () => {
    expect(timeKey(MODES.easy, 'auto-flag', false, 'area')).toBe('9x9x10+area');
    expect(timeKey(MODES.easy, 'auto-flag', true, 'area')).toBe(
      '9x9x10+hint+area',
    );
    expect(timeKey(MODES.easy, 'off', false, 'area')).toBe('9x9x10:off+area');
    expect(timeKey(MODES.easy, 'shading', true, 'area')).toBe(
      '9x9x10:shading+hint+area',
    );
    // Under the first rule the game had, the key is what it always was.
    expect(timeKey(MODES.easy, 'auto-flag', false, 'tile')).toBe('9x9x10');
    expect(timeKey(MODES.easy, 'shading', true, 'tile')).toBe(
      '9x9x10:shading+hint',
    );
  });

  it('does not depend on which way round the board is', () => {
    expect(timeKey({ rows: 30, cols: 16, mines: 99 }, 'off')).toBe(
      timeKey({ rows: 16, cols: 30, mines: 99 }, 'off'),
    );
  });
});

describe('remembering the level', () => {
  it('reads back what was saved', () => {
    const storage = memoryStorage();
    saveAssist('shading', storage);
    expect(storage.getItem(ASSIST_STORAGE_KEY)).toBe('shading');
    expect(loadAssist(storage)).toBe('shading');
  });

  it('falls back to the default', () => {
    expect(loadAssist(memoryStorage())).toBe('auto-flag');
    expect(loadAssist(memoryStorage({ [ASSIST_STORAGE_KEY]: 'max' }))).toBe(
      'auto-flag',
    );
    expect(loadAssist(null)).toBe('auto-flag');
    expect(loadAssist(throwingStorage)).toBe('auto-flag');
  });

  it('survives storage that cannot be written', () => {
    expect(() => saveAssist('off', throwingStorage)).not.toThrow();
    expect(() => saveAssist('off', null)).not.toThrow();
  });
});

import { describe, expect, it } from 'vitest';
import {
  ASSIST_DESCRIPTIONS,
  ASSIST_LABELS,
  ASSIST_LEVELS,
  ASSIST_STORAGE_KEY,
  assistAtLeast,
  DEFAULT_ASSIST,
  higherAssist,
  isAssistLevel,
  loadAssist,
  saveAssist,
  showsFigures,
  timeKey,
} from './assist';
import { PRESETS } from '../core/boards';
import { blockedStorage, memoryStorage } from './testing/storage';

describe('assist levels', () => {
  it('run from no help to full help, and full help is the default', () => {
    expect(ASSIST_LEVELS).toEqual(['off', 'hints', 'chances', 'full']);
    expect(DEFAULT_ASSIST).toBe('full');
    expect(ASSIST_LABELS).toEqual({
      off: 'Off',
      hints: 'Hints only',
      chances: 'Chances',
      full: 'Scores',
    });
    for (const level of ASSIST_LEVELS) {
      expect(ASSIST_DESCRIPTIONS[level].length, level).toBeGreaterThan(20);
    }
  });

  it('compares levels by how much they show', () => {
    expect(assistAtLeast('full', 'hints')).toBe(true);
    expect(assistAtLeast('hints', 'hints')).toBe(true);
    expect(assistAtLeast('off', 'hints')).toBe(false);
    expect(assistAtLeast('hints', 'full')).toBe(false);
    expect(assistAtLeast('chances', 'hints')).toBe(true);
    expect(assistAtLeast('chances', 'full')).toBe(false);
    expect(higherAssist('chances', 'full')).toBe('full');
    expect(higherAssist('chances', 'hints')).toBe('chances');
    expect(higherAssist('off', 'hints')).toBe('hints');
    expect(higherAssist('full', 'hints')).toBe('full');
    expect(higherAssist('hints', 'hints')).toBe('hints');
  });

  it('shows figures at the two levels that have them', () => {
    expect(ASSIST_LEVELS.filter(showsFigures)).toEqual(['chances', 'full']);
  });

  it('recognises only the level names', () => {
    expect(isAssistLevel('off')).toBe(true);
    expect(isAssistLevel('hints')).toBe(true);
    expect(isAssistLevel('chances')).toBe(true);
    expect(isAssistLevel('full')).toBe(true);
    // The levels there were before these.
    expect(isAssistLevel('shading')).toBe(false);
    expect(isAssistLevel('percentages')).toBe(false);
    expect(isAssistLevel('auto-flag')).toBe(false);
    expect(isAssistLevel('Off')).toBe(false);
    expect(isAssistLevel('')).toBe(false);
    expect(isAssistLevel(null)).toBe(false);
    expect(isAssistLevel(3)).toBe(false);
  });
});

describe('timeKey', () => {
  it('keeps full help on the bare board key, as before levels existed', () => {
    expect(timeKey(PRESETS.easy, 'full')).toBe('9x9x10');
  });

  it('gives every other level a key of its own', () => {
    expect(timeKey(PRESETS.easy, 'off')).toBe('9x9x10:off');
    expect(timeKey(PRESETS.easy, 'hints')).toBe('9x9x10:hints');
    expect(timeKey(PRESETS.easy, 'chances')).toBe('9x9x10:chances');
    expect(timeKey(PRESETS.easy, 'chances', true, 'area')).toBe(
      '9x9x10:chances+hint+area',
    );
  });

  it('gives games with a hint a key of their own, at every level', () => {
    expect(timeKey(PRESETS.easy, 'full', true)).toBe('9x9x10+hint');
    expect(timeKey(PRESETS.easy, 'hints', true)).toBe('9x9x10:hints+hint');
    // Without one, the key is what it was before hints were told apart.
    expect(timeKey(PRESETS.easy, 'full', false)).toBe('9x9x10');
    expect(timeKey(PRESETS.easy, 'hints', false)).toBe('9x9x10:hints');
  });

  it('gives games whose first click keeps an area clear a key of their own', () => {
    expect(timeKey(PRESETS.easy, 'full', false, 'area')).toBe('9x9x10+area');
    expect(timeKey(PRESETS.easy, 'full', true, 'area')).toBe(
      '9x9x10+hint+area',
    );
    expect(timeKey(PRESETS.easy, 'off', false, 'area')).toBe('9x9x10:off+area');
    expect(timeKey(PRESETS.easy, 'hints', true, 'area')).toBe(
      '9x9x10:hints+hint+area',
    );
    // Under the first rule the game had, the key is what it always was.
    expect(timeKey(PRESETS.easy, 'full', false, 'tile')).toBe('9x9x10');
    expect(timeKey(PRESETS.easy, 'hints', true, 'tile')).toBe(
      '9x9x10:hints+hint',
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
    saveAssist('hints', storage);
    expect(storage.getItem(ASSIST_STORAGE_KEY)).toBe('hints');
    expect(loadAssist(storage)).toBe('hints');
  });

  it('reads a level that is no longer one as the default', () => {
    for (const old of ['shading', 'percentages', 'auto-flag']) {
      expect(loadAssist(memoryStorage({ [ASSIST_STORAGE_KEY]: old }))).toBe(
        'full',
      );
    }
  });

  it('falls back to the default', () => {
    expect(loadAssist(memoryStorage())).toBe('full');
    expect(loadAssist(memoryStorage({ [ASSIST_STORAGE_KEY]: 'max' }))).toBe(
      'full',
    );
    expect(loadAssist(null)).toBe('full');
    expect(loadAssist(blockedStorage)).toBe('full');
  });

  it('survives storage that cannot be written', () => {
    expect(() => saveAssist('off', blockedStorage)).not.toThrow();
    expect(() => saveAssist('off', null)).not.toThrow();
  });
});

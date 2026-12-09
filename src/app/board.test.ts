import { describe, expect, it } from 'vitest';
import {
  BOARD_STORAGE_KEY,
  DEFAULT_MODE,
  loadBoard,
  modeOf,
  saveBoard,
} from './board';
import { PRESETS } from '../core/boards';
import { difficultConfig, MAX_SIZE } from './modes';
import { blockedStorage, memoryStorage } from './testing/storage';

/** Storage holding `stored` as the remembered value, or nothing. */
const holding = (stored?: string) =>
  memoryStorage(stored === undefined ? {} : { [BOARD_STORAGE_KEY]: stored });

const EASY = { mode: 'easy', config: PRESETS.easy };

/** A custom board as it is remembered. */
const customBoard = (rows: number, cols: number, mines: number): string =>
  JSON.stringify({ mode: 'custom', rows, cols, mines });

describe('the chosen board', () => {
  it('is easy to begin with', () => {
    expect(DEFAULT_MODE).toBe('easy');
    expect(loadBoard(memoryStorage(), true)).toEqual(EASY);
    expect(loadBoard(memoryStorage(), false)).toEqual(EASY);
  });

  it('takes the name of the preset its size matches, either way round', () => {
    expect(modeOf(PRESETS.easy)).toBe('easy');
    expect(modeOf(PRESETS.normal)).toBe('normal');
    expect(modeOf(difficultConfig(true))).toBe('difficult');
    expect(modeOf(difficultConfig(false))).toBe('difficult');
    expect(modeOf({ rows: 9, cols: 9, mines: 11 })).toBe('custom');
  });

  it('is remembered by name when it is a preset', () => {
    const storage = memoryStorage();
    saveBoard({ mode: 'normal', config: PRESETS.normal }, storage);
    expect(JSON.parse(storage.getItem(BOARD_STORAGE_KEY)!)).toEqual({
      mode: 'normal',
    });
    expect(loadBoard(storage, true)).toEqual({
      mode: 'normal',
      config: PRESETS.normal,
    });
  });

  it('turns a remembered difficult board to the screen it is loaded on', () => {
    const storage = memoryStorage();
    saveBoard({ mode: 'difficult', config: difficultConfig(true) }, storage);
    expect(loadBoard(storage, true)).toEqual({
      mode: 'difficult',
      config: { rows: 16, cols: 30, mines: 99 },
    });
    expect(loadBoard(storage, false)).toEqual({
      mode: 'difficult',
      config: { rows: 30, cols: 16, mines: 99 },
    });
  });

  it('is remembered with its size when it is custom', () => {
    const storage = memoryStorage();
    const config = { rows: 30, cols: 16, mines: 99 };
    saveBoard({ mode: 'custom', config }, storage);
    expect(JSON.parse(storage.getItem(BOARD_STORAGE_KEY)!)).toEqual({
      mode: 'custom',
      ...config,
    });
    // Custom even though it matches a preset, and not turned.
    expect(loadBoard(storage, true)).toEqual({ mode: 'custom', config });
    expect(loadBoard(storage, false)).toEqual({ mode: 'custom', config });
  });

  it('forces a remembered custom board into the limits', () => {
    const stored = JSON.stringify({
      mode: 'custom',
      rows: 400,
      cols: 3.4,
      mines: 100_000,
    });
    expect(loadBoard(holding(stored), true)).toEqual({
      mode: 'custom',
      config: { rows: MAX_SIZE, cols: 3, mines: MAX_SIZE * 3 - 1 },
    });
  });

  it('forces it into the tighter limits of a first click that keeps an area clear', () => {
    expect(loadBoard(holding(customBoard(9, 9, 80)), true, 'area')).toEqual({
      mode: 'custom',
      config: { rows: 9, cols: 9, mines: 72 },
    });
    expect(loadBoard(holding(customBoard(2, 6, 3)), true, 'area')).toEqual({
      mode: 'custom',
      config: { rows: 4, cols: 6, mines: 3 },
    });
    expect(loadBoard(holding(customBoard(9, 9, 80)), true, 'tile')).toEqual({
      mode: 'custom',
      config: { rows: 9, cols: 9, mines: 80 },
    });
  });

  it('is the default when what is remembered cannot be read', () => {
    const unreadable = [
      '',
      'difficult',
      '{',
      'null',
      '7',
      '[]',
      '{}',
      '{"mode":"huge"}',
      '{"mode":"custom"}',
      '{"mode":"custom","rows":5,"cols":5}',
      '{"mode":"custom","rows":"5","cols":5,"mines":5}',
      '{"mode":"custom","rows":null,"cols":5,"mines":5}',
      '{"rows":5,"cols":5,"mines":5}',
    ];
    for (const stored of unreadable) {
      expect(loadBoard(holding(stored), true), stored).toEqual(EASY);
    }
    expect(loadBoard(null, true)).toEqual(EASY);
    expect(loadBoard(blockedStorage, true)).toEqual(EASY);
    expect(() => saveBoard(EASY as never, blockedStorage)).not.toThrow();
    expect(() => saveBoard(EASY as never, null)).not.toThrow();
  });
});

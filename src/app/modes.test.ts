import { describe, expect, it } from 'vitest';
import { maxMines } from '../core/board';
import { PRESETS } from '../core/boards';
import {
  boardKey,
  clampConfig,
  defaultMines,
  difficultConfig,
  minSize,
  modeName,
  presetConfig,
} from './modes';
import { formatTime, TIME_LIMIT_MS } from './time';

describe('modes', () => {
  it('has the three preset boards', () => {
    expect(PRESETS.easy).toEqual({ rows: 9, cols: 9, mines: 10 });
    expect(PRESETS.normal).toEqual({ rows: 16, cols: 16, mines: 40 });
    expect(PRESETS.difficult).toEqual({ rows: 16, cols: 30, mines: 99 });
  });

  it('turns the difficult board to fit the screen', () => {
    expect(difficultConfig(true)).toEqual({ rows: 16, cols: 30, mines: 99 });
    expect(difficultConfig(false)).toEqual({ rows: 30, cols: 16, mines: 99 });
    expect(presetConfig('difficult', false)).toEqual(difficultConfig(false));
    expect(presetConfig('easy', false)).toEqual(PRESETS.easy);
  });

  it('keys a board the same whichever way round it is', () => {
    expect(boardKey(difficultConfig(true))).toBe('16x30x99');
    expect(boardKey(difficultConfig(false))).toBe('16x30x99');
    expect(boardKey({ rows: 9, cols: 9, mines: 10 })).toBe('9x9x10');
    expect(boardKey({ rows: 12, cols: 5, mines: 7 })).toBe('5x12x7');
  });

  it('names boards', () => {
    expect(modeName(PRESETS.easy)).toBe('EASY');
    expect(modeName(PRESETS.normal)).toBe('NORMAL');
    expect(modeName(difficultConfig(true))).toBe('DIFFICULT');
    expect(modeName(difficultConfig(false))).toBe('DIFFICULT');
    expect(modeName({ rows: 9, cols: 9, mines: 11 })).toBe('CUSTOM');
    expect(modeName({ rows: 10, cols: 9, mines: 10 })).toBe('CUSTOM');
  });

  it('computes the custom mine range and default', () => {
    expect(maxMines({ rows: 2, cols: 2 }, 'tile')).toBe(3);
    expect(maxMines({ rows: 30, cols: 30 }, 'tile')).toBe(899);
    expect(defaultMines(2, 2)).toBe(1);
    expect(defaultMines(9, 9)).toBe(17); // ceil(16.2)
    expect(defaultMines(30, 30)).toBe(180);
  });

  it('leaves room for the area the first click keeps clear', () => {
    expect(maxMines({ rows: 9, cols: 9 }, 'tile')).toBe(80);
    expect(maxMines({ rows: 9, cols: 9 }, 'area')).toBe(72);
    expect(maxMines({ rows: 30, cols: 30 }, 'area')).toBe(891);
    expect(minSize()).toBe(2);
    expect(minSize('tile')).toBe(2);
    // The smallest board with room for a mine beside the area, each way.
    expect(minSize('area')).toBe(4);
    expect(maxMines({ rows: 4, cols: 4 }, 'area')).toBe(7);
    expect(clampConfig({ rows: 2, cols: 3, mines: 5 }, 'area')).toEqual({
      rows: 4,
      cols: 4,
      mines: 5,
    });
    expect(clampConfig({ rows: 9, cols: 9, mines: 80 }, 'area')).toEqual({
      rows: 9,
      cols: 9,
      mines: 72,
    });
    for (const board of Object.values(PRESETS)) {
      expect(clampConfig(board, 'area')).toEqual(board);
    }
  });

  it('clamps configurations into the custom limits', () => {
    expect(clampConfig({ rows: 1, cols: 99, mines: 0 })).toEqual({
      rows: 2,
      cols: 30,
      mines: 1,
    });
    expect(clampConfig({ rows: 3, cols: 3, mines: 50 })).toEqual({
      rows: 3,
      cols: 3,
      mines: 8,
    });
    expect(clampConfig({ rows: 4.4, cols: 5.6, mines: 3 })).toEqual({
      rows: 4,
      cols: 6,
      mines: 3,
    });
    expect(clampConfig(PRESETS.normal)).toEqual(PRESETS.normal);
  });
});

describe('formatTime', () => {
  it('formats as mm:ss, rounding down', () => {
    expect(formatTime(0)).toBe('00:00');
    expect(formatTime(999)).toBe('00:00');
    expect(formatTime(1000)).toBe('00:01');
    expect(formatTime(61_500)).toBe('01:01');
    expect(formatTime(600_000)).toBe('10:00');
  });

  it('caps at 59:59', () => {
    expect(formatTime(TIME_LIMIT_MS)).toBe('59:59');
    expect(formatTime(TIME_LIMIT_MS * 3)).toBe('59:59');
    expect(formatTime(-5)).toBe('00:00');
  });
});

import type { BoardConfig } from '../core/types';

export type PresetId = 'easy' | 'normal' | 'difficult';
export type ModeName = 'EASY' | 'NORMAL' | 'DIFFICULT' | 'CUSTOM';

/** The preset boards. `difficult` is given in landscape; see `presetConfig`. */
export const MODES: Readonly<Record<PresetId, BoardConfig>> = {
  easy: { rows: 9, cols: 9, mines: 10 },
  normal: { rows: 16, cols: 16, mines: 40 },
  difficult: { rows: 16, cols: 30, mines: 99 },
};

/** Limits of the custom sliders. */
export const MIN_SIZE = 2;
export const MAX_SIZE = 30;
export const MIN_MINES = 1;

/** The difficult board, turned to fit the screen: 16×30 wide, 30×16 tall. */
export function difficultConfig(landscape: boolean): BoardConfig {
  return landscape
    ? MODES.difficult
    : { rows: 30, cols: 16, mines: MODES.difficult.mines };
}

/** The board for a preset on a screen of the given orientation. */
export function presetConfig(id: PresetId, landscape: boolean): BoardConfig {
  return id === 'difficult' ? difficultConfig(landscape) : MODES[id];
}

/**
 * Identifies a board for best times, whichever way round it is:
 * `"{smaller}x{larger}x{mines}"`.
 */
export function bestTimeKey(config: BoardConfig): string {
  const smaller = Math.min(config.rows, config.cols);
  const larger = Math.max(config.rows, config.cols);
  return `${smaller}x${larger}x${config.mines}`;
}

const NAMES = new Map<string, ModeName>([
  [bestTimeKey(MODES.easy), 'EASY'],
  [bestTimeKey(MODES.normal), 'NORMAL'],
  [bestTimeKey(MODES.difficult), 'DIFFICULT'],
]);

/** A custom board that happens to match a preset takes the preset's name. */
export function modeName(config: BoardConfig): ModeName {
  return NAMES.get(bestTimeKey(config)) ?? 'CUSTOM';
}

/** Every tile but one may hold a mine. */
export function maxMines(rows: number, cols: number): number {
  return rows * cols - 1;
}

/** The mine count the custom sliders fall back to when the size changes. */
export function defaultMines(rows: number, cols: number): number {
  return Math.ceil(rows * cols * 0.2);
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(Math.max(Math.round(value), low), high);
}

/** Forces a configuration into the custom limits. */
export function clampConfig(config: BoardConfig): BoardConfig {
  const rows = clamp(config.rows, MIN_SIZE, MAX_SIZE);
  const cols = clamp(config.cols, MIN_SIZE, MAX_SIZE);
  const mines = clamp(config.mines, MIN_MINES, maxMines(rows, cols));
  return { rows, cols, mines };
}

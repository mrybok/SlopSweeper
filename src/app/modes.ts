import { maxMines as mostMines } from '../core/board';
import { PRESETS } from '../core/boards';
import type { PresetId } from '../core/boards';
import type { BoardConfig, StartRule } from '../core/types';

export type ModeName = 'EASY' | 'NORMAL' | 'DIFFICULT' | 'CUSTOM';

/** Limits of the custom sliders. */
export const MAX_SIZE = 30;
export const MIN_MINES = 1;

/**
 * The shortest side a custom board may have. Where the first click keeps an
 * area clear, a smaller board would have no room left for a mine.
 */
export function minSize(start: StartRule = 'tile'): number {
  return start === 'area' ? 4 : 2;
}

/** The difficult board, turned to fit the screen: 16×30 wide, 30×16 tall. */
export function difficultConfig(landscape: boolean): BoardConfig {
  return landscape
    ? PRESETS.difficult
    : { rows: 30, cols: 16, mines: PRESETS.difficult.mines };
}

/** The board for a preset on a screen of the given orientation. */
export function presetConfig(id: PresetId, landscape: boolean): BoardConfig {
  return id === 'difficult' ? difficultConfig(landscape) : PRESETS[id];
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
  [bestTimeKey(PRESETS.easy), 'EASY'],
  [bestTimeKey(PRESETS.normal), 'NORMAL'],
  [bestTimeKey(PRESETS.difficult), 'DIFFICULT'],
]);

/** A custom board that happens to match a preset takes the preset's name. */
export function modeName(config: BoardConfig): ModeName {
  return NAMES.get(bestTimeKey(config)) ?? 'CUSTOM';
}

/**
 * Every tile may hold a mine but the ones the first click keeps clear: one
 * tile, or under the `area` rule the nine of a tile and its neighbours.
 */
export function maxMines(
  rows: number,
  cols: number,
  start: StartRule = 'tile',
): number {
  return mostMines({ rows, cols }, start);
}

/** The mine count the custom sliders fall back to when the size changes. */
export function defaultMines(rows: number, cols: number): number {
  return Math.ceil(rows * cols * 0.2);
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(Math.max(Math.round(value), low), high);
}

/** Forces a configuration into the custom limits, which follow `start`. */
export function clampConfig(
  config: BoardConfig,
  start: StartRule = 'tile',
): BoardConfig {
  const rows = clamp(config.rows, minSize(start), MAX_SIZE);
  const cols = clamp(config.cols, minSize(start), MAX_SIZE);
  const mines = clamp(config.mines, MIN_MINES, maxMines(rows, cols, start));
  return { rows, cols, mines };
}

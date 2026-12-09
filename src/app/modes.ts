import { maxMines } from '../core/board';
import { PRESETS } from '../core/boards';
import type { PresetId } from '../core/boards';
import type { BoardConfig, StartRule } from '../core/types';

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
 * Identifies a board, whichever way round it is:
 * `"{smaller}x{larger}x{mines}"`. It tells which preset a board is, and is
 * what the keys of its best times and its games won begin with (`timeKey`).
 */
export function boardKey(config: BoardConfig): string {
  const smaller = Math.min(config.rows, config.cols);
  const larger = Math.max(config.rows, config.cols);
  return `${smaller}x${larger}x${config.mines}`;
}

/** Which board button of the settings panel a board goes with. */
export type BoardMode = PresetId | 'custom';

export const PRESET_IDS = Object.keys(PRESETS) as PresetId[];

/** The presets as the settings name them. */
export const PRESET_LABELS: Readonly<Record<PresetId, string>> = {
  easy: 'Easy',
  normal: 'Normal',
  difficult: 'Difficult',
};

/** The preset a board matches, whichever way round it is; custom if none. */
export function modeOf(config: BoardConfig): BoardMode {
  const key = boardKey(config);
  return PRESET_IDS.find((id) => boardKey(PRESETS[id]) === key) ?? 'custom';
}

/**
 * The name a result is shown under, in capitals. A custom board that
 * happens to match a preset takes the preset's name.
 */
export function modeName(config: BoardConfig): string {
  const mode = modeOf(config);
  return (mode === 'custom' ? 'Custom' : PRESET_LABELS[mode]).toUpperCase();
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
  const mines = clamp(config.mines, MIN_MINES, maxMines({ rows, cols }, start));
  return { rows, cols, mines };
}

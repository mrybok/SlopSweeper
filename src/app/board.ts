import type { BoardConfig, StartRule } from '../core/types';
import type { StorageLike } from './bestTimes';
import { PRESETS } from '../core/boards';
import { bestTimeKey, clampConfig, presetConfig } from './modes';
import type { PresetId } from '../core/boards';

/** Which board button of the settings panel is lit. */
export type BoardMode = PresetId | 'custom';

/**
 * The board the player chose. The mode is kept beside the size, so that
 * custom stays chosen even while its sliders happen to match a preset.
 */
export interface BoardChoice {
  readonly mode: BoardMode;
  readonly config: BoardConfig;
}

export const DEFAULT_MODE: PresetId = 'easy';

const PRESET_IDS = Object.keys(PRESETS) as PresetId[];

function isPresetId(value: unknown): value is PresetId {
  return PRESET_IDS.includes(value as PresetId);
}

/** The preset a board matches, whichever way round it is; custom if none. */
export function modeOf(config: BoardConfig): BoardMode {
  const key = bestTimeKey(config);
  return PRESET_IDS.find((id) => bestTimeKey(PRESETS[id]) === key) ?? 'custom';
}

/** Where the chosen board is remembered between visits. */
export const BOARD_STORAGE_KEY = 'websweeper:board:v1';

function defaultBoard(landscape: boolean): BoardChoice {
  return { mode: DEFAULT_MODE, config: presetConfig(DEFAULT_MODE, landscape) };
}

/**
 * The remembered board, on a screen of the given orientation; the default
 * when there is none or it is unreadable.
 *
 * A preset is remembered by its name alone, so the difficult board is turned
 * to fit the screen it is loaded on, as it is when its button is pressed.
 * A custom board is forced into the limits `start` sets.
 */
export function loadBoard(
  storage: StorageLike | null,
  landscape: boolean,
  start: StartRule = 'tile',
): BoardChoice {
  try {
    const stored: unknown = JSON.parse(
      storage?.getItem(BOARD_STORAGE_KEY) ?? 'null',
    );
    if (typeof stored !== 'object' || stored === null) {
      return defaultBoard(landscape);
    }
    const { mode, rows, cols, mines } = stored as Record<string, unknown>;
    if (isPresetId(mode)) {
      return { mode, config: presetConfig(mode, landscape) };
    }
    if (
      mode === 'custom' &&
      [rows, cols, mines].every(
        (value) => typeof value === 'number' && Number.isFinite(value),
      )
    ) {
      const config = { rows, cols, mines } as BoardConfig;
      return { mode, config: clampConfig(config, start) };
    }
  } catch {
    // Corrupt JSON or storage that throws on access.
  }
  return defaultBoard(landscape);
}

export function saveBoard(
  choice: BoardChoice,
  storage: StorageLike | null,
): void {
  const { mode, config } = choice;
  const { rows, cols, mines } = config;
  try {
    storage?.setItem(
      BOARD_STORAGE_KEY,
      JSON.stringify(
        mode === 'custom' ? { mode, rows, cols, mines } : { mode },
      ),
    );
  } catch {
    // Full or blocked storage: the choice lasts for this visit only.
  }
}

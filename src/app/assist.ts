import type { BoardConfig, StartRule } from '../core/types';
import type { StorageLike } from './bestTimes';
import { bestTimeKey } from './modes';

/**
 * How much of the solver the player gets, least first. Each level includes
 * the one before it.
 *
 * - `off`: plain Minesweeper. Nothing from the solver, hints included.
 * - `hints`: the board shows nothing of the solver, but a hint can be asked
 *   for.
 * - `full`: closed tiles are shaded by their risk and show it as a figure
 *   (the chance of a mine, weighed against progress as the player has set it,
 *   `safety.ts`), the top bar has the chance of a mine away from the numbers,
 *   and tiles proven to be mines are flagged for the player.
 *
 * There used to be four (`off`, `shading`, `percentages`, `auto-flag`). A
 * remembered level that is not one of today's is read as the default, and
 * records kept under `:shading` and `:percentages` are no longer read: they
 * lie in storage until all records are reset.
 */
export const ASSIST_LEVELS = ['off', 'hints', 'full'] as const;

export type AssistLevel = (typeof ASSIST_LEVELS)[number];

/** Everything on: how the game played before there was a choice. */
export const DEFAULT_ASSIST: AssistLevel = 'full';

export const ASSIST_LABELS: Readonly<Record<AssistLevel, string>> = {
  off: 'Off',
  hints: 'Hints only',
  full: 'Percentages',
};

/** One line on what each level gives, for tooltips and the help text. */
export const ASSIST_DESCRIPTIONS: Readonly<Record<AssistLevel, string>> = {
  off: 'Plain Minesweeper: nothing from the solver, and no hints.',
  hints: 'Nothing is shown on the tiles, but you can ask for a hint.',
  full: 'Hints, plus every closed tile shaded by its risk and showing it as a figure, and a flag on every tile proven to be a mine.',
};

export function isAssistLevel(value: unknown): value is AssistLevel {
  return ASSIST_LEVELS.includes(value as AssistLevel);
}

/** Whether `level` gives the player at least what `minimum` does. */
export function assistAtLeast(
  level: AssistLevel,
  minimum: AssistLevel,
): boolean {
  return ASSIST_LEVELS.indexOf(level) >= ASSIST_LEVELS.indexOf(minimum);
}

/** The more helpful of two levels. */
export function higherAssist(a: AssistLevel, b: AssistLevel): AssistLevel {
  return assistAtLeast(a, b) ? a : b;
}

/**
 * The key a best time is kept under: one per board, per level, per games
 * played with a hint or without (`hinted`), and per rule of the first click
 * (`start`). Times at full assistance use the bare board key, which is what
 * every time recorded before levels existed was played with and stored as;
 * games without a hint, and games under the `tile` rule, add nothing to the
 * key, for the same reason.
 */
export function timeKey(
  config: BoardConfig,
  level: AssistLevel,
  hinted = false,
  start: StartRule = 'tile',
): string {
  const board = bestTimeKey(config);
  const key = level === DEFAULT_ASSIST ? board : `${board}:${level}`;
  return `${key}${hinted ? '+hint' : ''}${start === 'area' ? '+area' : ''}`;
}

/** Where the chosen level is remembered between visits. */
export const ASSIST_STORAGE_KEY = 'websweeper:assist:v1';

/** The remembered level; the default when there is none or it is unreadable. */
export function loadAssist(storage: StorageLike | null): AssistLevel {
  try {
    const stored = storage?.getItem(ASSIST_STORAGE_KEY);
    return isAssistLevel(stored) ? stored : DEFAULT_ASSIST;
  } catch {
    return DEFAULT_ASSIST;
  }
}

export function saveAssist(
  level: AssistLevel,
  storage: StorageLike | null,
): void {
  try {
    storage?.setItem(ASSIST_STORAGE_KEY, level);
  } catch {
    // Full or blocked storage: the choice lasts for this visit only.
  }
}

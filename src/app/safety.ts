import type { StorageLike } from './bestTimes';

/**
 * How much being safe counts against progress, in percent, in the figures on
 * the tiles and in hints: from 0 (progress alone) to 100 (the plain chance of
 * a mine), in steps of `SAFETY_STEP`. It is the player's to set at the one
 * level of solver help that shows the risk (`full` in `assist.ts`); hints
 * where the board shows nothing go by the default, whatever is remembered.
 *
 * The default is the weight of the policy that wins the most games
 * (`HINT_SAFETY` in `core/policy/hint.ts`; a test holds the two together).
 */
export const DEFAULT_SAFETY = 90;

export const SAFETY_STEP = 5;

/** The nearest weight the slider can take; the default for anything else. */
export function toSafety(value: unknown): number {
  const number = typeof value === 'string' ? Number(value) : value;
  if (typeof number !== 'number' || !Number.isFinite(number)) {
    return DEFAULT_SAFETY;
  }
  const stepped = Math.round(number / SAFETY_STEP) * SAFETY_STEP;
  return Math.min(100, Math.max(0, stepped));
}

/** Where the chosen weight is remembered between visits. */
export const SAFETY_STORAGE_KEY = 'websweeper:safety:v1';

/** The remembered weight; the default when there is none or it is unreadable. */
export function loadSafety(storage: StorageLike | null): number {
  try {
    const stored = storage?.getItem(SAFETY_STORAGE_KEY);
    // `Number('')` is 0, which nobody chose.
    return stored === null || stored === undefined || stored.trim() === ''
      ? DEFAULT_SAFETY
      : toSafety(stored);
  } catch {
    return DEFAULT_SAFETY;
  }
}

export function saveSafety(safety: number, storage: StorageLike | null): void {
  try {
    storage?.setItem(SAFETY_STORAGE_KEY, String(safety));
  } catch {
    // Full or blocked storage: the choice lasts for this visit only.
  }
}

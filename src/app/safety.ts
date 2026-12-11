import { HINT_SAFETY } from '../core/policy/risk';
import { readItem, writeItem } from './storage';
import type { StorageLike } from './storage';

/**
 * How much being safe counts against progress, in percent, in the figures on
 * the tiles and in hints: from 0 (progress alone) to 100 (the plain chance of
 * a mine), in steps of `SAFETY_STEP`. It is the player's to set at the one
 * level of solver help that shows the risk (`full` in `assist.ts`); hints
 * where the board shows nothing go by the default, whatever is remembered.
 *
 * The default is the weight of the policy that wins the most games.
 */
export const DEFAULT_SAFETY = HINT_SAFETY;

/**
 * Half of five, so that the slider can stand on the default: seven parts to
 * one is 87.5.
 */
export const SAFETY_STEP = 2.5;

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
  const stored = readItem(storage, SAFETY_STORAGE_KEY);
  // `Number('')` is 0, which nobody chose.
  return stored === null || stored.trim() === ''
    ? DEFAULT_SAFETY
    : toSafety(stored);
}

export function saveSafety(safety: number, storage: StorageLike | null): void {
  writeItem(storage, SAFETY_STORAGE_KEY, String(safety));
}

import { START_RULES } from '../core/types';
import type { StartRule } from '../core/types';
import type { StorageLike } from './bestTimes';

/**
 * What the first click of a game is protected from (`StartRule` in the
 * core): a mine under it, or a mine under it or next to it.
 *
 * The default is the rule the game has always had, and the one the guessing
 * rules were chosen under. The README and `docs/heuristics.md` give every
 * figure for both.
 */
export const DEFAULT_START: StartRule = 'tile';

export const START_LABELS: Readonly<Record<StartRule, string>> = {
  tile: 'Safe tile',
  area: 'Safe area',
};

/** One line on what each rule promises, for tooltips and the settings. */
export const START_DESCRIPTIONS: Readonly<Record<StartRule, string>> = {
  tile: 'The first tile you open is never a mine. The tiles next to it can be.',
  area: 'Neither the first tile you open nor any tile next to it is a mine, so it always opens an area.',
};

export function isStartRule(value: unknown): value is StartRule {
  return START_RULES.includes(value as StartRule);
}

/** Where the chosen rule is remembered between visits. */
export const START_STORAGE_KEY = 'websweeper:start:v1';

/** The remembered rule; the default when there is none or it is unreadable. */
export function loadStart(storage: StorageLike | null): StartRule {
  try {
    const stored = storage?.getItem(START_STORAGE_KEY);
    return isStartRule(stored) ? stored : DEFAULT_START;
  } catch {
    return DEFAULT_START;
  }
}

export function saveStart(start: StartRule, storage: StorageLike | null): void {
  try {
    storage?.setItem(START_STORAGE_KEY, start);
  } catch {
    // Full or blocked storage: the choice lasts for this visit only.
  }
}

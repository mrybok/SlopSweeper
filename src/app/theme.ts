import type { StorageLike } from './bestTimes';

/**
 * The colours the page is drawn in: `system` follows the device's own
 * setting, the other two hold whatever it says.
 */
export const THEMES = ['system', 'light', 'dark'] as const;

export type Theme = (typeof THEMES)[number];

export const DEFAULT_THEME: Theme = 'system';

export const THEME_LABELS: Readonly<Record<Theme, string>> = {
  system: 'System',
  light: 'Light',
  dark: 'Dark',
};

export function isTheme(value: unknown): value is Theme {
  return THEMES.includes(value as Theme);
}

/**
 * Where the chosen theme is remembered between visits. `index.html` reads
 * the same key before the first paint, so that a page held light or dark
 * does not flash the other; a test holds the two together.
 */
export const THEME_STORAGE_KEY = 'websweeper:theme:v1';

/** The remembered theme; the default when there is none or it is unreadable. */
export function loadTheme(storage: StorageLike | null): Theme {
  try {
    const stored = storage?.getItem(THEME_STORAGE_KEY);
    return isTheme(stored) ? stored : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

export function saveTheme(theme: Theme, storage: StorageLike | null): void {
  try {
    storage?.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Full or blocked storage: the choice lasts for this visit only.
  }
}

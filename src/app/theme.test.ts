import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_THEME,
  loadTheme,
  saveTheme,
  THEME_LABELS,
  THEME_STORAGE_KEY,
  THEMES,
} from './theme';
import { blockedStorage, memoryStorage } from './testing/storage';

/** Storage holding `stored` as the remembered value, or nothing. */
const holding = (stored?: string) =>
  memoryStorage(stored === undefined ? {} : { [THEME_STORAGE_KEY]: stored });

describe('the theme', () => {
  it('follows the device until the player chooses', () => {
    expect(DEFAULT_THEME).toBe('system');
    expect(loadTheme(memoryStorage())).toBe('system');
    expect(loadTheme(null)).toBe('system');
  });

  it('has a label for every choice', () => {
    for (const theme of THEMES) expect(THEME_LABELS[theme]).toMatch(/\w/);
  });

  it('is remembered', () => {
    const storage = memoryStorage();
    for (const theme of THEMES) {
      saveTheme(theme, storage);
      expect(storage.getItem(THEME_STORAGE_KEY)).toBe(theme);
      expect(loadTheme(storage)).toBe(theme);
    }
  });

  it('falls back on the default for anything it does not know', () => {
    for (const stored of ['', 'auto', 'DARK', '{"theme":"dark"}']) {
      expect(loadTheme(holding(stored))).toBe('system');
    }
  });

  it('survives storage that throws', () => {
    expect(loadTheme(blockedStorage)).toBe('system');
    expect(() => saveTheme('dark', blockedStorage)).not.toThrow();
  });

  it('is read under the same key by the page before its first paint', () => {
    const page = readFileSync('index.html', 'utf8');
    expect(page).toContain(`'${THEME_STORAGE_KEY}'`);
    // The page takes the two fixed themes and nothing else.
    expect(page).toContain("'light'");
    expect(page).toContain("'dark'");
  });
});

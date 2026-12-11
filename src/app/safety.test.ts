import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SAFETY,
  loadSafety,
  SAFETY_STEP,
  SAFETY_STORAGE_KEY,
  saveSafety,
  toSafety,
} from './safety';
import { blockedStorage, memoryStorage } from './testing/storage';

/** Storage holding `stored` as the remembered value, or nothing. */
const holding = (stored?: string) =>
  memoryStorage(stored === undefined ? {} : { [SAFETY_STORAGE_KEY]: stored });

describe('the weight of safety', () => {
  it('defaults to 87.5, which the slider can stand on', () => {
    expect(DEFAULT_SAFETY).toBe(87.5);
    // The slider can stand on it.
    expect(DEFAULT_SAFETY % SAFETY_STEP).toBe(0);
  });

  it('is kept to the steps from 0 to 100', () => {
    expect(toSafety(90)).toBe(90);
    expect(toSafety(0)).toBe(0);
    expect(toSafety(100)).toBe(100);
    expect(toSafety(87.5)).toBe(87.5);
    expect(toSafety(71)).toBe(70);
    expect(toSafety(72)).toBe(72.5);
    expect(toSafety(74)).toBe(75);
    expect(toSafety(-20)).toBe(0);
    expect(toSafety(250)).toBe(100);
    expect(toSafety('35')).toBe(35);
    expect(toSafety('12.5')).toBe(12.5);
  });

  it('is the default for anything that is not a number', () => {
    for (const value of [Number.NaN, Infinity, 'much', null, undefined, {}]) {
      expect(toSafety(value)).toBe(DEFAULT_SAFETY);
    }
  });

  it('is remembered', () => {
    const storage = memoryStorage();
    expect(loadSafety(storage)).toBe(DEFAULT_SAFETY);
    saveSafety(35, storage);
    expect(storage.getItem(SAFETY_STORAGE_KEY)).toBe('35');
    expect(loadSafety(storage)).toBe(35);
    saveSafety(0, storage);
    expect(loadSafety(storage)).toBe(0);
    saveSafety(87.5, storage);
    expect(storage.getItem(SAFETY_STORAGE_KEY)).toBe('87.5');
    expect(loadSafety(storage)).toBe(87.5);
  });

  it('is the default when what is remembered cannot be read', () => {
    expect(loadSafety(holding('plenty'))).toBe(DEFAULT_SAFETY);
    expect(loadSafety(holding(''))).toBe(DEFAULT_SAFETY);
    expect(loadSafety(holding(' '))).toBe(DEFAULT_SAFETY);
    expect(loadSafety(holding('61'))).toBe(60);
    expect(loadSafety(null)).toBe(DEFAULT_SAFETY);
    expect(loadSafety(blockedStorage)).toBe(DEFAULT_SAFETY);
    expect(() => saveSafety(50, blockedStorage)).not.toThrow();
    expect(() => saveSafety(50, null)).not.toThrow();
  });
});

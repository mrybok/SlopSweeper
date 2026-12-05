import { describe, expect, it } from 'vitest';
import { createRng } from './rng';

function take(seed: number, count: number): number[] {
  const random = createRng(seed);
  return Array.from({ length: count }, () => random());
}

describe('createRng', () => {
  it('gives the same sequence for the same seed', () => {
    expect(take(12345, 50)).toEqual(take(12345, 50));
  });

  it('gives different sequences for different seeds', () => {
    expect(take(1, 10)).not.toEqual(take(2, 10));
  });

  it('stays in [0, 1)', () => {
    for (const seed of [0, 1, -1, 2 ** 32 - 1, 987654321]) {
      for (const value of take(seed, 2000)) {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThan(1);
      }
    }
  });

  it('is roughly uniform', () => {
    const buckets = Array.from({ length: 10 }, () => 0);
    for (const value of take(42, 20000)) {
      const bucket = Math.floor(value * 10);
      buckets[bucket] = (buckets[bucket] ?? 0) + 1;
    }
    for (const count of buckets) {
      expect(count).toBeGreaterThan(1800);
      expect(count).toBeLessThan(2200);
    }
  });
});

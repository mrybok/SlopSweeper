import { describe, expect, it } from 'vitest';
import { mcnemarExact, pairCounts, pairedDifference, wilson } from './stats';

describe('wilson', () => {
  it('says nothing of no games at all', () => {
    expect(wilson(0, 0)).toEqual({ low: 0, high: 1 });
  });

  it('matches values worked out by hand', () => {
    const half = wilson(50, 100);
    expect(half.low).toBeCloseTo(0.4038, 4);
    expect(half.high).toBeCloseTo(0.5962, 4);
    // With no wins the upper end is z² / (n + z²).
    const none = wilson(0, 10);
    expect(none.low).toBe(0);
    expect(none.high).toBeCloseTo(0.2775, 4);
    const all = wilson(10, 10);
    expect(all.low).toBeCloseTo(0.7225, 4);
    expect(all.high).toBe(1);
  });

  it('narrows as the games grow, around the same rate', () => {
    const few = wilson(38, 100);
    const many = wilson(3800, 10_000);
    expect(many.high - many.low).toBeLessThan((few.high - few.low) / 5);
    expect(many.low).toBeLessThan(0.38);
    expect(many.high).toBeGreaterThan(0.38);
  });

  it('says nothing about no games', () => {
    expect(wilson(0, 0)).toEqual({ low: 0, high: 1 });
  });
});

describe('pairCounts', () => {
  it('sorts the games into the four cells', () => {
    const a = Uint8Array.from([1, 1, 1, 0, 0, 0, 1]);
    const b = Uint8Array.from([1, 0, 0, 1, 0, 0, 1]);
    expect(pairCounts(a, b)).toEqual({
      both: 2,
      onlyA: 2,
      onlyB: 1,
      neither: 2,
    });
  });

  it('refuses results of different lengths', () => {
    expect(() => pairCounts(new Uint8Array(3), new Uint8Array(4))).toThrow(
      RangeError,
    );
  });
});

describe('pairedDifference', () => {
  it('matches a value worked out by hand', () => {
    // (15.5 - 5.5) / 102 ± 1.96 · sqrt(21 - 100 / 102) / 102
    const { difference, interval } = pairedDifference({
      both: 30,
      onlyA: 15,
      onlyB: 5,
      neither: 50,
    });
    expect(difference).toBeCloseTo(0.1, 12);
    expect(interval.low).toBeCloseTo(0.01206, 4);
    expect(interval.high).toBeCloseTo(0.18402, 4);
  });

  it('says nothing either way of no games at all', () => {
    expect(
      pairedDifference({ both: 0, onlyA: 0, onlyB: 0, neither: 0 }),
    ).toEqual({ difference: 0, interval: { low: -1, high: 1 } });
  });

  it('changes sign when the two are swapped', () => {
    const one = pairedDifference({ both: 7, onlyA: 9, onlyB: 2, neither: 4 });
    const other = pairedDifference({ both: 7, onlyA: 2, onlyB: 9, neither: 4 });
    expect(other.difference).toBeCloseTo(-one.difference, 12);
    expect(other.interval.low).toBeCloseTo(-one.interval.high, 12);
    expect(other.interval.high).toBeCloseTo(-one.interval.low, 12);
  });

  it('depends only on the games the two disagree on', () => {
    // The same 60 disagreements among 1000 games, whatever the win rate.
    const strong = pairedDifference({
      both: 900,
      onlyA: 40,
      onlyB: 20,
      neither: 40,
    });
    const weak = pairedDifference({
      both: 40,
      onlyA: 40,
      onlyB: 20,
      neither: 900,
    });
    expect(weak).toEqual(strong);
  });

  it('keeps a width when the two never disagree', () => {
    const { difference, interval } = pairedDifference({
      both: 10,
      onlyA: 0,
      onlyB: 0,
      neither: 10,
    });
    expect(difference).toBe(0);
    expect(interval.low).toBeLessThan(-0.05);
    expect(interval.high).toBeCloseTo(-interval.low, 12);
  });
});

describe('mcnemarExact', () => {
  it('matches binomial tails worked out by hand', () => {
    expect(mcnemarExact(0, 5)).toBeCloseTo(2 / 32, 12);
    expect(mcnemarExact(1, 6)).toBeCloseTo((2 * (1 + 7)) / 128, 12);
    expect(mcnemarExact(6, 1)).toBeCloseTo(0.125, 12);
  });

  it('is 1 for an even split and for no disagreement', () => {
    expect(mcnemarExact(5, 5)).toBe(1);
    expect(mcnemarExact(0, 0)).toBe(1);
  });

  it('stays a probability for thousands of games', () => {
    const close = mcnemarExact(4000, 4100);
    expect(close).toBeGreaterThan(0.2);
    expect(close).toBeLessThan(0.35);
    expect(mcnemarExact(4000, 5000)).toBeLessThan(1e-15);
    expect(mcnemarExact(4000, 5000)).toBeGreaterThanOrEqual(0);
  });
});

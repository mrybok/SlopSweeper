import { describe, expect, it } from 'vitest';
import { parseView } from './ascii';
import { bruteForce } from './oracle';

describe('bruteForce', () => {
  it('gives mines / tiles everywhere on a fully closed board', () => {
    const view = parseView(['....', '....', '....'], 5);
    const { total, mineCounts } = bruteForce(view);
    expect(total).toBe(792n); // C(12, 5)
    expect(mineCounts).toHaveLength(12);
    for (const count of mineCounts) {
      // count / total === 5 / 12
      expect(count * 12n).toBe(total * 5n);
    }
  });

  it('respects an open number', () => {
    const { total, mineCounts } = bruteForce(parseView(['.1.'], 1));
    expect(total).toBe(2n);
    expect(mineCounts).toEqual([1n, 0n, 1n]);
  });

  it('finds the forced layout', () => {
    const { total, mineCounts } = bruteForce(
      parseView(['.10', '.10', '.10'], 1),
    );
    expect(total).toBe(1n);
    expect(mineCounts).toEqual([0n, 0n, 0n, 1n, 0n, 0n, 0n, 0n, 0n]);
  });

  it('puts the leftover mines on tiles that touch no number', () => {
    // Tiles 0 and 2 share one mine; tile 3 is out of sight.
    expect(bruteForce(parseView(['.1..'], 1))).toEqual({
      total: 2n,
      mineCounts: [1n, 0n, 1n, 0n],
    });
    expect(bruteForce(parseView(['.1..'], 2))).toEqual({
      total: 2n,
      mineCounts: [1n, 0n, 1n, 2n],
    });
  });

  it('counts flagged tiles as closed', () => {
    expect(bruteForce(parseView(['F1.'], 1))).toEqual(
      bruteForce(parseView(['.1.'], 1)),
    );
  });

  it('reports zero placements for an impossible view', () => {
    expect(bruteForce(parseView(['.1.'], 2)).total).toBe(0n);
    expect(bruteForce(parseView(['.3.'], 2)).total).toBe(0n);
    expect(bruteForce(parseView(['..'], 3)).total).toBe(0n);
  });

  it('handles zero mines', () => {
    expect(bruteForce(parseView(['..', '..'], 0))).toEqual({
      total: 1n,
      mineCounts: [0n, 0n, 0n, 0n],
    });
    expect(bruteForce(parseView(['.1'], 0)).total).toBe(0n);
  });

  it('handles a board with nothing closed', () => {
    expect(bruteForce(parseView(['00'], 0)).total).toBe(1n);
    expect(bruteForce(parseView(['00'], 1)).total).toBe(0n);
  });

  it('enumerates up to 22 closed tiles and refuses more', () => {
    const row = '.'.repeat(11);
    expect(bruteForce(parseView([row, row], 1)).total).toBe(22n);
    expect(() => bruteForce(parseView(['.'.repeat(23)], 1))).toThrow(
      /too many/,
    );
    expect(() => bruteForce(parseView([row, row, row], 1))).toThrow(/too many/);
  });

  it('refuses a view taken after a loss', () => {
    expect(() => bruteForce(parseView(['*1.'], 1))).toThrow(/game is over/);
  });
});

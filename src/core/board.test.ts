import { describe, expect, it } from 'vitest';
import {
  colOf,
  indexOf,
  maxMines,
  neighbours,
  rowOf,
  tileCount,
} from './board';

describe('maxMines', () => {
  it('leaves one tile free under the tile rule', () => {
    expect(maxMines({ rows: 9, cols: 9 }, 'tile')).toBe(80);
    expect(maxMines({ rows: 1, cols: 1 }, 'tile')).toBe(0);
  });

  it('leaves the largest area a click keeps clear under the area rule', () => {
    expect(maxMines({ rows: 9, cols: 9 }, 'area')).toBe(72);
    expect(maxMines({ rows: 16, cols: 30 }, 'area')).toBe(471);
    expect(maxMines({ rows: 4, cols: 4 }, 'area')).toBe(7);
    expect(maxMines({ rows: 3, cols: 3 }, 'area')).toBe(0);
    // A board too narrow for nine tiles around a click.
    expect(maxMines({ rows: 2, cols: 5 }, 'area')).toBe(4);
    expect(maxMines({ rows: 1, cols: 5 }, 'area')).toBe(2);
    expect(maxMines({ rows: 2, cols: 2 }, 'area')).toBe(0);
  });
});

describe('index conversion', () => {
  it('round-trips on a non-square board', () => {
    const size = { rows: 3, cols: 7 };
    expect(tileCount(size)).toBe(21);
    const seen = new Set<number>();
    for (let row = 0; row < size.rows; row++) {
      for (let col = 0; col < size.cols; col++) {
        const index = indexOf(size, row, col);
        expect(rowOf(size, index)).toBe(row);
        expect(colOf(size, index)).toBe(col);
        seen.add(index);
      }
    }
    expect(seen).toEqual(new Set(Array.from({ length: 21 }, (_, i) => i)));
  });
});

describe('neighbours', () => {
  const size = { rows: 4, cols: 5 };

  it('gives 3 for corners, 5 for edges, 8 inside', () => {
    expect(neighbours(size, indexOf(size, 0, 0))).toHaveLength(3);
    expect(neighbours(size, indexOf(size, 0, 4))).toHaveLength(3);
    expect(neighbours(size, indexOf(size, 3, 0))).toHaveLength(3);
    expect(neighbours(size, indexOf(size, 3, 4))).toHaveLength(3);
    expect(neighbours(size, indexOf(size, 0, 2))).toHaveLength(5);
    expect(neighbours(size, indexOf(size, 2, 0))).toHaveLength(5);
    expect(neighbours(size, indexOf(size, 2, 4))).toHaveLength(5);
    expect(neighbours(size, indexOf(size, 1, 1))).toHaveLength(8);
  });

  it('lists adjacent tiles in row-major order', () => {
    expect(neighbours(size, indexOf(size, 1, 1))).toEqual([
      0, 1, 2, 5, 7, 10, 11, 12,
    ]);
    expect(neighbours(size, indexOf(size, 0, 0))).toEqual([1, 5, 6]);
  });

  it('never leaves the board, wraps a row, or includes the tile itself', () => {
    for (let index = 0; index < tileCount(size); index++) {
      const around = neighbours(size, index);
      expect(new Set(around).size).toBe(around.length);
      for (const next of around) {
        expect(next).not.toBe(index);
        expect(next).toBeGreaterThanOrEqual(0);
        expect(next).toBeLessThan(tileCount(size));
        expect(Math.abs(rowOf(size, next) - rowOf(size, index))).toBeLessThan(
          2,
        );
        expect(Math.abs(colOf(size, next) - colOf(size, index))).toBeLessThan(
          2,
        );
      }
    }
  });

  it('handles degenerate boards', () => {
    expect(neighbours({ rows: 1, cols: 1 }, 0)).toEqual([]);
    expect(neighbours({ rows: 1, cols: 4 }, 1)).toEqual([0, 2]);
    expect(neighbours({ rows: 2, cols: 2 }, 0)).toEqual([1, 2, 3]);
  });
});

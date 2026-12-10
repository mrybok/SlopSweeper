import { describe, expect, it } from 'vitest';
import { createRng } from '../core/rng';
import { joinFigures } from './groups';
import type { Joined } from './groups';

/**
 * Groups a board written as rows of characters: a digit or a letter is the
 * figure a tile shows, a dot a tile that shows none.
 */
function join(rows: string[]): (Joined | null)[] {
  const figures = rows
    .join('')
    .split('')
    .map((mark) => (mark === '.' ? null : mark.charCodeAt(0)));
  return joinFigures(figures, rows.length, rows[0]!.length);
}

const ALONE = {
  top: false,
  right: false,
  bottom: false,
  left: false,
  topLeft: false,
  topRight: false,
  bottomLeft: false,
  bottomRight: false,
};

describe('joinFigures', () => {
  it('leaves alone a tile with no equal beside it, and a tile with no figure', () => {
    expect(join(['12', '34'])).toEqual([null, null, null, null]);
    expect(join(['..', '..'])).toEqual([null, null, null, null]);
    // Corner to corner is not side by side.
    expect(join(['1.', '.1'])).toEqual([null, null, null, null]);
    expect(join(['12', '21'])).toEqual([null, null, null, null]);
  });

  it('joins two tiles and puts the figure on the line between them', () => {
    expect(join(['11'])).toEqual([
      { ...ALONE, right: true, label: { right: 0.5, down: 0 } },
      { ...ALONE, left: true, label: null },
    ]);
    expect(join(['1', '1'])).toEqual([
      { ...ALONE, bottom: true, label: { right: 0, down: 0.5 } },
      { ...ALONE, top: true, label: null },
    ]);
  });

  it('puts the figure on the middle tile of an odd row', () => {
    const [first, middle, last] = join(['777']);
    expect(first).toEqual({ ...ALONE, right: true, label: null });
    expect(middle).toEqual({
      ...ALONE,
      left: true,
      right: true,
      label: { right: 0, down: 0 },
    });
    expect(last).toEqual({ ...ALONE, left: true, label: null });
  });

  it('puts the figure where four tiles of a block meet', () => {
    const joined = join(['55', '55']);
    expect(joined.map((tile) => tile?.label)).toEqual([
      { right: 0.5, down: 0.5 },
      null,
      null,
      null,
    ]);
    expect(joined[3]).toEqual({ ...ALONE, top: true, left: true, label: null });
  });

  it('keeps groups of other figures apart, and tiles of one figure that do not touch', () => {
    const joined = join(['1122', '3.11']);
    expect(joined[0]?.right).toBe(true);
    expect(joined[1]).toMatchObject({
      left: true,
      right: false,
      bottom: false,
    });
    expect(joined[2]).toMatchObject({ left: false, right: true });
    expect(joined[4]).toBeNull();
    expect(joined[5]).toBeNull();
    // The two ones below are a group of their own, with a figure of its own.
    expect(joined[6]).toMatchObject({ top: false, right: true });
    expect(joined.filter((tile) => tile?.label != null)).toHaveLength(3);
  });

  it('marks the corner at which a group turns inwards', () => {
    // An L: the tile in its bend has group tiles above and to the right, and
    // none diagonally across.
    const joined = join(['1.', '11']);
    expect(joined[2]).toMatchObject({
      top: true,
      right: true,
      topRight: true,
      topLeft: false,
      bottomRight: false,
    });
    expect(joined[0]).toMatchObject({ bottom: true, bottomRight: false });
    // The same bend turned each of the other three ways.
    expect(join(['.1', '11'])[3]).toMatchObject({
      topLeft: true,
      topRight: false,
      bottomLeft: false,
      bottomRight: false,
    });
    expect(join(['11', '.1'])[1]).toMatchObject({
      topLeft: false,
      topRight: false,
      bottomLeft: true,
      bottomRight: false,
    });
    expect(join(['11', '1.'])[0]).toMatchObject({
      topLeft: false,
      topRight: false,
      bottomLeft: false,
      bottomRight: true,
    });
    // A full block turns inwards nowhere.
    for (const tile of join(['11', '11'])) {
      expect(tile).toMatchObject({
        topLeft: false,
        topRight: false,
        bottomLeft: false,
        bottomRight: false,
      });
    }
  });

  it('keeps the figure of a ring on the ring, not in its hole', () => {
    const joined = join(['111', '1.1', '111']);
    expect(joined[4]).toBeNull();
    const carriers = joined.flatMap((tile, index) =>
      tile?.label ? [{ index, ...tile.label }] : [],
    );
    // Every spot on the ring is as far from the hole's middle as the next;
    // the first in reading order of the nearest is taken.
    expect(carriers).toEqual([{ index: 1, right: 0, down: 0 }]);
  });

  it('gives every group one figure, on tiles of the group, on boards made at random', () => {
    const random = createRng(2026);
    for (let board = 0; board < 300; board++) {
      const rows = 1 + Math.floor(random() * 7);
      const cols = 1 + Math.floor(random() * 7);
      const figures = Array.from({ length: rows * cols }, () => {
        const pick = Math.floor(random() * 4);
        return pick === 3 ? null : pick;
      });
      const joined = joinFigures(figures, rows, cols);
      const at = (row: number, col: number) =>
        row >= 0 && row < rows && col >= 0 && col < cols
          ? row * cols + col
          : -1;

      // Flood fill from every tile, by the sides the answer says are joined.
      const seen = new Set<number>();
      for (let start = 0; start < rows * cols; start++) {
        const row = Math.floor(start / cols);
        const col = start % cols;
        const beside = [
          at(row - 1, col),
          at(row, col + 1),
          at(row + 1, col),
          at(row, col - 1),
        ];
        const equal = beside.map(
          (other) =>
            other !== -1 &&
            figures[start] !== null &&
            figures[other] === figures[start],
        );
        const tile = joined[start] ?? null;
        if (tile === null) {
          // On its own: no figure, or no equal beside it.
          expect(equal).toEqual([false, false, false, false]);
          continue;
        }
        expect([tile.top, tile.right, tile.bottom, tile.left]).toEqual(equal);
        if (seen.has(start)) continue;

        const members = [start];
        seen.add(start);
        for (const member of members) {
          const info = joined[member]!;
          const r = Math.floor(member / cols);
          const c = member % cols;
          const next = [
            info.top ? at(r - 1, c) : -1,
            info.right ? at(r, c + 1) : -1,
            info.bottom ? at(r + 1, c) : -1,
            info.left ? at(r, c - 1) : -1,
          ];
          for (const other of next) {
            if (other !== -1 && !seen.has(other)) {
              seen.add(other);
              members.push(other);
            }
          }
        }
        const carriers = members.filter((member) => joined[member]!.label);
        expect(carriers).toHaveLength(1);
        const carrier = carriers[0]!;
        const { right, down } = joined[carrier]!.label!;
        const r = Math.floor(carrier / cols);
        const c = carrier % cols;
        // The figure lies on tiles of the group only.
        if (right > 0) expect(members).toContain(at(r, c + 1));
        if (down > 0) expect(members).toContain(at(r + 1, c));
        if (right > 0 && down > 0) expect(members).toContain(at(r + 1, c + 1));
      }
    }
  });
});

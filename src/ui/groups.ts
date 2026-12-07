/**
 * How a tile is drawn as part of a group: closed tiles side by side that show
 * the same figure are drawn as one slab with one figure on it, so that a
 * board on which every tile has a figure is easier to take in.
 */
export interface Joined {
  /** Whether the tile above, to the right, below, to the left is of the group. */
  readonly top: boolean;
  readonly right: boolean;
  readonly bottom: boolean;
  readonly left: boolean;
  /**
   * The corners at which the slab turns inwards: the tiles on both sides of
   * the corner are of the group and the one diagonally across is not.
   */
  readonly topLeft: boolean;
  readonly topRight: boolean;
  readonly bottomLeft: boolean;
  readonly bottomRight: boolean;
  /**
   * On the one tile that carries the group's figure: how far from the tile's
   * middle the figure stands, in tiles, to the right and down. Each is 0 or
   * 0.5, which puts the figure on a tile, on the line between two, or where
   * four meet. `null` on every other tile of the group.
   */
  readonly label: { readonly right: number; readonly down: number } | null;
}

/**
 * Groups the tiles that show the same figure and touch along a side.
 * `figures` has, per tile in reading order, the figure the tile shows, or
 * `null` for a tile that shows none and joins nothing. The answer has, per
 * tile, how it is joined to its group, or `null` for a tile on its own.
 *
 * A group's figure stands as near to the middle of the group as it can while
 * lying wholly on tiles of the group: the middle of a tile, of the line
 * between two, or of four that meet. Of spots equally near, the first in
 * reading order.
 */
export function joinFigures(
  figures: readonly (number | null)[],
  rows: number,
  cols: number,
): (Joined | null)[] {
  const joined: (Joined | null)[] = Array.from(
    { length: rows * cols },
    () => null,
  );
  /** The group of each tile, by number; -1 while it has none. */
  const group = new Int32Array(rows * cols).fill(-1);
  /** Whether the tile in that row and column exists and is of the group. */
  const within = (id: number, row: number, col: number): boolean =>
    row >= 0 &&
    row < rows &&
    col >= 0 &&
    col < cols &&
    group[row * cols + col] === id;

  let groups = 0;
  for (let first = 0; first < rows * cols; first++) {
    const figure = figures[first] ?? null;
    if (figure === null || group[first] !== -1) continue;
    const id = groups++;
    const members = [first];
    group[first] = id;
    for (let next = 0; next < members.length; next++) {
      const tile = members[next]!;
      const row = Math.floor(tile / cols);
      const col = tile % cols;
      for (const [toRow, toCol] of [
        [row - 1, col],
        [row, col + 1],
        [row + 1, col],
        [row, col - 1],
      ] as const) {
        if (toRow < 0 || toRow >= rows || toCol < 0 || toCol >= cols) continue;
        const to = toRow * cols + toCol;
        if (group[to] === -1 && figures[to] === figure) {
          group[to] = id;
          members.push(to);
        }
      }
    }
    if (members.length === 1) continue;
    members.sort((a, b) => a - b);

    // The middle of the group, and the spot nearest to it. Places are counted
    // in half tiles and distances kept whole, so that equal ones are equal.
    const size = members.length;
    let rowSum = 0;
    let colSum = 0;
    for (const tile of members) {
      rowSum += Math.floor(tile / cols);
      colSum += tile % cols;
    }
    let anchor = members[0]!;
    let label = { right: 0, down: 0 };
    let nearest = Infinity;
    for (const tile of members) {
      const row = Math.floor(tile / cols);
      const col = tile % cols;
      for (const down of [0, 1]) {
        for (const right of [0, 1]) {
          if (down === 1 && !within(id, row + 1, col)) continue;
          if (right === 1 && !within(id, row, col + 1)) continue;
          if (down === 1 && right === 1 && !within(id, row + 1, col + 1)) {
            continue;
          }
          const distance =
            (size * (2 * row + down) - 2 * rowSum) ** 2 +
            (size * (2 * col + right) - 2 * colSum) ** 2;
          if (distance < nearest) {
            nearest = distance;
            anchor = tile;
            label = { right: right / 2, down: down / 2 };
          }
        }
      }
    }

    for (const tile of members) {
      const row = Math.floor(tile / cols);
      const col = tile % cols;
      const top = within(id, row - 1, col);
      const right = within(id, row, col + 1);
      const bottom = within(id, row + 1, col);
      const left = within(id, row, col - 1);
      joined[tile] = {
        top,
        right,
        bottom,
        left,
        topLeft: top && left && !within(id, row - 1, col - 1),
        topRight: top && right && !within(id, row - 1, col + 1),
        bottomLeft: bottom && left && !within(id, row + 1, col - 1),
        bottomRight: bottom && right && !within(id, row + 1, col + 1),
        label: tile === anchor ? label : null,
      };
    }
  }
  return joined;
}

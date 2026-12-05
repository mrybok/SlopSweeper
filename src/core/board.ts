import type { GridSize, TileIndex } from './types';

export function tileCount(size: GridSize): number {
  return size.rows * size.cols;
}

export function indexOf(size: GridSize, row: number, col: number): TileIndex {
  return row * size.cols + col;
}

export function rowOf(size: GridSize, index: TileIndex): number {
  return Math.floor(index / size.cols);
}

export function colOf(size: GridSize, index: TileIndex): number {
  return index % size.cols;
}

/**
 * The tiles adjacent to `index` (up to eight), in row-major order. Never
 * includes `index` itself or anything off the board.
 */
export function neighbours(size: GridSize, index: TileIndex): TileIndex[] {
  const { rows, cols } = size;
  const row = Math.floor(index / cols);
  const col = index % cols;
  const result: TileIndex[] = [];
  for (let r = row - 1; r <= row + 1; r++) {
    if (r < 0 || r >= rows) continue;
    for (let c = col - 1; c <= col + 1; c++) {
      if (c < 0 || c >= cols) continue;
      if (r === row && c === col) continue;
      result.push(r * cols + c);
    }
  }
  return result;
}

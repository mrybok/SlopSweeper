import type { GridSize, StartRule, TileIndex } from './types';

export function tileCount(size: GridSize): number {
  return size.rows * size.cols;
}

/**
 * The most mines a board can hold and still keep what `start` promises of
 * the first click, wherever it lands: every tile but one, or every tile but
 * the largest area a click protects (the tile and its neighbours: nine tiles
 * on a board at least three tiles each way).
 */
export function maxMines(size: GridSize, start: StartRule): number {
  const kept =
    start === 'area' ? Math.min(size.rows, 3) * Math.min(size.cols, 3) : 1;
  return Math.max(0, tileCount(size) - kept);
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

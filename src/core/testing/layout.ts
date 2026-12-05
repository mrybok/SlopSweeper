import { createGameWithMines } from '../game';
import type { BoardConfig, GameState, TileIndex } from '../types';

/**
 * Parses a hand-written mine layout, one string per row: `*` is a mine, `.`
 * is safe. Example: `['*..', '...']` is a 2×3 board with a mine at index 0.
 */
export function parseLayout(rows: readonly string[]): {
  config: BoardConfig;
  mines: TileIndex[];
} {
  const cols = rows[0]?.length ?? 0;
  const mines: TileIndex[] = [];
  rows.forEach((line, row) => {
    if (line.length !== cols) {
      throw new Error(`row ${row} has ${line.length} tiles, expected ${cols}`);
    }
    [...line].forEach((char, col) => {
      if (char === '*') mines.push(row * cols + col);
      else if (char !== '.') {
        throw new Error(`unexpected '${char}' at row ${row}, col ${col}`);
      }
    });
  });
  return { config: { rows: rows.length, cols, mines: mines.length }, mines };
}

/** A game with the given fixed layout, ready for its first reveal. */
export function gameFromLayout(rows: readonly string[]): GameState {
  const { config, mines } = parseLayout(rows);
  return createGameWithMines(config, mines);
}

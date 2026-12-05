import { CLOSED, FLAGGED, MINE } from '../../types';
import type { BoardView } from '../../types';

/**
 * Parses a hand-written player view, one string per row: `.` closed, `F`
 * flagged, `0`–`8` open, `*` a mine shown after a loss. Spaces are ignored, so
 * `'1 . F'` and `'1.F'` are the same row. `mines` is the board's total.
 */
export function parseView(rows: readonly string[], mines: number): BoardView {
  const lines = rows.map((row) => [...row.replaceAll(' ', '')]);
  const cols = lines[0]?.length ?? 0;
  const cells = new Int8Array(lines.length * cols);
  lines.forEach((line, row) => {
    if (line.length !== cols) {
      throw new Error(`row ${row} has ${line.length} tiles, expected ${cols}`);
    }
    line.forEach((char, col) => {
      let cell: number;
      if (char === '.') cell = CLOSED;
      else if (char === 'F') cell = FLAGGED;
      else if (char === '*') cell = MINE;
      else if (char >= '0' && char <= '8') cell = Number(char);
      else throw new Error(`unexpected '${char}' at row ${row}, col ${col}`);
      cells[row * cols + col] = cell;
    });
  });
  return { rows: lines.length, cols, mines, cells };
}

/** The inverse of `parseView`, for readable failure messages. */
export function formatView(view: BoardView): string[] {
  const lines: string[] = [];
  for (let row = 0; row < view.rows; row++) {
    let line = '';
    for (let col = 0; col < view.cols; col++) {
      const cell = view.cells[row * view.cols + col]!;
      if (cell === CLOSED) line += '.';
      else if (cell === FLAGGED) line += 'F';
      else if (cell === MINE) line += '*';
      else line += String(cell);
    }
    lines.push(line);
  }
  return lines;
}

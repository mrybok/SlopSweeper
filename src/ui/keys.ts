/**
 * Where a key takes the keyboard's place on the board from tile `at`, or
 * `null` for a key that does not move it. `key` is `KeyboardEvent.key`, a
 * letter in lower case.
 *
 * - The arrows move one tile and stop at the edges.
 * - Home and End go to the ends of the row, Page Up and Page Down to the
 *   ends of the column.
 * - U, I, J and K go to the corners, laid out as the keys are: U top left,
 *   I top right, J bottom left, K bottom right.
 */
export function cursorAfter(
  key: string,
  at: number,
  rows: number,
  cols: number,
): number | null {
  const row = Math.floor(at / cols);
  const col = at % cols;
  const tile = (toRow: number, toCol: number): number => toRow * cols + toCol;
  const bottom = rows - 1;
  const right = cols - 1;
  switch (key) {
    case 'ArrowUp':
      return tile(Math.max(row - 1, 0), col);
    case 'ArrowDown':
      return tile(Math.min(row + 1, bottom), col);
    case 'ArrowLeft':
      return tile(row, Math.max(col - 1, 0));
    case 'ArrowRight':
      return tile(row, Math.min(col + 1, right));
    case 'Home':
      return tile(row, 0);
    case 'End':
      return tile(row, right);
    case 'PageUp':
      return tile(0, col);
    case 'PageDown':
      return tile(bottom, col);
    case 'u':
      return tile(0, 0);
    case 'i':
      return tile(0, right);
    case 'j':
      return tile(bottom, 0);
    case 'k':
      return tile(bottom, right);
    default:
      return null;
  }
}

/** Whether the key moves by one tile, not to an edge or a corner. */
export function isStep(key: string): boolean {
  return key.startsWith('Arrow');
}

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

// The window-level key handlers (Enter in `App.svelte`, the board's keys in
// `Board.svelte`, `M`, `H`, `B` and Escape in `Navbar.svelte`) each leave a
// key alone in some places. What follows is what they have in common; which
// places each one means is said here, side by side.

/** With one of these held the key belongs to the browser (Ctrl+F, Ctrl+K). */
export function modified(event: KeyboardEvent): boolean {
  return event.ctrlKey || event.altKey || event.metaKey;
}

/** Whether the event came from inside an element that matches `selector`. */
export function within(event: Event, selector: string): boolean {
  return (
    event.target instanceof Element && event.target.closest(selector) !== null
  );
}

/** A dialog keeps its keys to itself. */
export const DIALOG = 'dialog';
/**
 * Where the keys of the board mean something else: a slider moves by the
 * arrows, a text field types, and a dialog keeps its keys.
 */
export const FIELD_OR_DIALOG = 'input, select, textarea, dialog';
/**
 * Where a letter is typed. A slider does nothing with one, so `M` works on
 * the panel's own sliders.
 */
export const TEXT_FIELD = 'textarea, select, input:not([type="range"])';
/** Where Enter keeps its usual meaning. A tile is a button, and is not meant. */
export const CONTROL = 'input, select, textarea, button, a, dialog';
/** A tile of the board. */
export const TILE = '[data-index]';

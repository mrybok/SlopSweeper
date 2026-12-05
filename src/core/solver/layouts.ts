import { tileCount } from '../board';
import { CLOSED, FLAGGED } from '../types';
import type { BoardView, TileIndex } from '../types';
import { buildFrontier } from './frontier';

export interface ListOptions {
  /** Above this many layouts the listing is given up. */
  readonly maxLayouts: number;
  /**
   * Above this many tiles tried as safe or as a mine the listing is given up.
   * Defaults to `DEFAULT_LIST_STEPS`.
   */
  readonly maxSteps?: number;
}

/**
 * Enough for a few thousand layouts of a board with a few dozen undecided
 * tiles; a search that wanders through dead ends instead stops here.
 */
export const DEFAULT_LIST_STEPS = 1_000_000;

/**
 * Every mine layout that fits the view, each as a mask over the whole board
 * (1 where a mine is). Empty when no layout fits; `null` when there are more
 * than `maxLayouts`, or the search took more than `maxSteps`.
 *
 * `solve` counts the layouts without listing them, which is what lets it
 * handle positions with more layouts than could ever be listed. This is for
 * the few positions, late in a game, where so few are left that each can be
 * looked at. Flags are ignored, as in `solve`.
 */
export function listLayouts(
  view: BoardView,
  options: ListOptions,
): Uint8Array[] | null {
  const size = tileCount(view);
  const front = buildFrontier(view);
  const minesLeft = view.mines - front.mines.length;
  if (front.status === 'inconsistent' || minesLeft < 0) return [];

  // Tiles are decided in the order the constraints mention them, so that a
  // number is checked as soon as the last tile around it is decided. The
  // tiles away from the numbers come last: any of them can take what is left.
  const order: TileIndex[] = [];
  const position = new Int32Array(size).fill(-1);
  for (const constraint of front.constraints) {
    for (const tile of constraint.vars) {
      if (position[tile] !== -1) continue;
      position[tile] = order.length;
      order.push(tile);
    }
  }
  for (let index = 0; index < size; index++) {
    const cell = view.cells[index];
    if (cell !== CLOSED && cell !== FLAGGED) continue;
    if (front.frontier[index] === 0) order.push(index);
  }

  const memberships: number[][] = order.map(() => []);
  front.constraints.forEach((constraint, c) => {
    for (const tile of constraint.vars) memberships[position[tile]!]!.push(c);
  });
  // Per constraint: mines still to place, and tiles still to decide.
  const need = Int32Array.from(front.constraints, (c) => c.count);
  const open = Int32Array.from(front.constraints, (c) => c.vars.length);

  const mask = new Uint8Array(size);
  for (const tile of front.mines) mask[tile] = 1;

  const maxSteps = options.maxSteps ?? DEFAULT_LIST_STEPS;
  const layouts: Uint8Array[] = [];
  let placed = 0;
  let steps = 0;
  let givenUp = false;

  const decide = (depth: number): void => {
    if (givenUp) return;
    if (depth === order.length) {
      // The bounds held on the way down, so every number has its mines. The
      // board has too, unless there was no tile to decide at all.
      if (placed !== minesLeft) return;
      if (layouts.length === options.maxLayouts) givenUp = true;
      else layouts.push(mask.slice());
      return;
    }
    if (++steps > maxSteps) {
      givenUp = true;
      return;
    }
    const tile = order[depth]!;
    const around = memberships[depth]!;
    const undecidedAfter = order.length - depth - 1;

    // Safe: every number around must still be able to get its mines, and so
    // must the board.
    if (
      minesLeft - placed <= undecidedAfter &&
      around.every((c) => open[c]! - 1 >= need[c]!)
    ) {
      for (const c of around) open[c]!--;
      decide(depth + 1);
      for (const c of around) open[c]!++;
    }
    // A mine: no number around may already have all of its mines.
    if (placed < minesLeft && around.every((c) => need[c]! > 0)) {
      for (const c of around) {
        open[c]!--;
        need[c]!--;
      }
      placed++;
      mask[tile] = 1;
      decide(depth + 1);
      mask[tile] = 0;
      placed--;
      for (const c of around) {
        open[c]!++;
        need[c]!++;
      }
    }
  };
  decide(0);

  return givenUp ? null : layouts;
}

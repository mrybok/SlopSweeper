import { neighbours } from '../board';
import { solveCounted } from '../solver';
import type { SolverResult } from '../solver';
import { CLOSED, FLAGGED } from '../types';
import type { BoardView, TileIndex } from '../types';
import { borderTiles, safestTiles } from './safest';

/**
 * What opening a tile would be worth, as a number of mine layouts: of the
 * layouts that fit `view`, how many have the tile safe and the outcome the
 * score is after. All candidates are scored on the same view, so the counts
 * compare directly and exactly. `null` when a count could not be completed.
 *
 * `solver` is the complete (`ok`) answer for `view`, with nothing proven safe.
 */
export type Score = (
  view: BoardView,
  solver: SolverResult,
  tile: TileIndex,
) => bigint | null;

/** `view` with `tile` open and showing `shown`. */
export function withOpened(
  view: BoardView,
  tile: TileIndex,
  shown: number,
): BoardView {
  const cells = view.cells.slice();
  cells[tile] = shown;
  return { rows: view.rows, cols: view.cols, mines: view.mines, cells };
}

/**
 * The numbers `tile` could show: from the mines already proven around it, up
 * to those plus every neighbour that is still undecided.
 */
function shownRange(
  view: BoardView,
  solver: SolverResult,
  tile: TileIndex,
): { lowest: number; undecided: number } {
  let lowest = 0;
  let undecided = 0;
  for (const next of neighbours(view, tile)) {
    const cell = view.cells[next];
    if (cell !== CLOSED && cell !== FLAGGED) continue;
    if (solver.probabilities[next] === 1) lowest++;
    else undecided++;
  }
  return { lowest, undecided };
}

/**
 * The layouts in which the tile shows the lowest number it can, so that every
 * undecided tile around it is safe. On an untouched part of the board that is
 * a zero. A tile with no undecided neighbour scores nothing: its number is
 * known beforehand.
 */
export const zeroLayouts: Score = (view, solver, tile) => {
  const { lowest, undecided } = shownRange(view, solver, tile);
  if (undecided === 0) return 0n;
  return solveCounted(withOpened(view, tile, lowest)).layouts;
};

/**
 * The layouts in which opening the tile proves at least one other tile safe,
 * so that the next move is not a guess. Each number the tile could show is
 * tried in turn.
 */
export const progressLayouts: Score = (view, solver, tile) => {
  const { lowest, undecided } = shownRange(view, solver, tile);
  let sum = 0n;
  for (let shown = lowest; shown <= lowest + undecided; shown++) {
    const { result, layouts } = solveCounted(withOpened(view, tile, shown));
    if (layouts === null) return null;
    if (result.safe.length > 0) sum += layouts;
  }
  return sum;
};

/**
 * The tiles of `tied` with the highest score, ascending, or `null` when a
 * score could not be computed.
 *
 * A tile that touches no number, and whose neighbours touch none either, is
 * scored once for each number of neighbours: all such tiles are alike, a
 * corner like any other corner. On a board with little open, that is most of
 * them.
 */
export function bestScored(
  view: BoardView,
  solver: SolverResult,
  tied: readonly TileIndex[],
  score: Score,
): TileIndex[] | null {
  const untouched = new Map<number, bigint | null>();
  let best: TileIndex[] = [];
  let bestScore = -1n;
  for (const tile of tied) {
    const around = neighbours(view, tile);
    const alike =
      solver.frontier[tile] === 0 &&
      around.every((next) => solver.frontier[next] === 0);
    let value: bigint | null;
    if (alike && untouched.has(around.length)) {
      value = untouched.get(around.length)!;
    } else {
      value = score(view, solver, tile);
      if (alike) untouched.set(around.length, value);
    }
    if (value === null) return null;
    if (value > bestScore) {
      best = [tile];
      bestScore = value;
    } else if (value === bestScore) {
      best.push(tile);
    }
  }
  return best;
}

/**
 * Of `safestTiles`, the ones with the highest `score`, ascending. Falls back
 * on the border rule (`borderTiles`) when there is nothing to look ahead
 * from or no need to: no solver answer or an incomplete one, a score that
 * could not be computed, a tile proven safe, or a single safest tile.
 */
export function lookaheadTiles(
  view: BoardView,
  solver: SolverResult | null,
  score: Score,
): TileIndex[] {
  if (solver !== null && solver.status === 'ok' && solver.safe.length === 0) {
    const tied = safestTiles(view, solver);
    if (tied.length > 1) {
      const best = bestScored(view, solver, tied, score);
      if (best !== null) return best;
    }
  }
  return borderTiles(view, solver);
}

/**
 * The tiles a hint may point at once a tile is open: the proven safe ones if
 * there are any, otherwise the least likely mines, and of those the ones most
 * likely to prove another tile safe (`progressLayouts`). Games guessed this
 * way are won more often than by the border rule alone (the README has the
 * figures). Takes several solves, so it is for the worker, not the page.
 */
export function hintTiles(
  view: BoardView,
  solver: SolverResult | null,
): TileIndex[] {
  return lookaheadTiles(view, solver, progressLayouts);
}

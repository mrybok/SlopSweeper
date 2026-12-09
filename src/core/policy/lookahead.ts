import { neighbours } from '../board';
import { solveCounted } from '../solver';
import type { SolveOptions, SolverResult } from '../solver';
import { isCovered } from '../types';
import type { BoardView, TileIndex } from '../types';
import { borderTiles, safestTiles } from './safest';

/**
 * What opening a tile would be worth, as numbers of mine layouts: of the
 * layouts that fit `view`, how many have the tile safe and the outcome the
 * score is after. All candidates are scored on the same view, so the counts
 * compare directly and exactly. `null` when a count could not be completed.
 *
 * A score may hold several counts. The first decides, and each of the others
 * only among tiles equal in all the ones before it. Every tile gets as many.
 *
 * `solver` is the complete (`ok`) answer for `view`, with nothing proven safe.
 */
export type Score = (
  view: BoardView,
  solver: SolverResult,
  tile: TileIndex,
) => readonly bigint[] | null;

/** Above zero when `a` is the higher score, below when `b` is. */
function compareScores(a: readonly bigint[], b: readonly bigint[]): number {
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return a[i]! > b[i]! ? 1 : -1;
  }
  return 0;
}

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
    if (!isCovered(cell)) continue;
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
  if (undecided === 0) return [0n];
  const { layouts } = solveCounted(withOpened(view, tile, lowest));
  return layouts === null ? null : [layouts];
};

/**
 * What opening the tile leads to, with each number it could show tried in
 * turn: `safe` is the layouts in which the tile is safe, `progress` those of
 * them in which at least one other tile is then proven safe, and `proven` is
 * the tiles proven safe, added up over the layouts. `null` when a count
 * could not be completed. `options` are those of each solve.
 */
export function provenAfter(
  view: BoardView,
  solver: SolverResult,
  tile: TileIndex,
  options: SolveOptions = {},
): { safe: bigint; progress: bigint; proven: bigint } | null {
  const { lowest, undecided } = shownRange(view, solver, tile);
  let safe = 0n;
  let progress = 0n;
  let proven = 0n;
  for (let shown = lowest; shown <= lowest + undecided; shown++) {
    const { result, layouts } = solveCounted(
      withOpened(view, tile, shown),
      options,
    );
    if (layouts === null) return null;
    safe += layouts;
    if (result.safe.length === 0) continue;
    progress += layouts;
    proven += layouts * BigInt(result.safe.length);
  }
  return { safe, progress, proven };
}

/**
 * The layouts in which opening the tile proves at least one other tile safe,
 * so that the next move is not a guess.
 */
export const progressLayouts: Score = (view, solver, tile) => {
  const after = provenAfter(view, solver, tile);
  return after === null ? null : [after.progress];
};

/**
 * As `progressLayouts`, and among tiles equal in that, how many tiles the
 * opening proves safe, added up over the layouts. Divided by the layouts that
 * fit the view, that is the number of safe tiles to expect after the move.
 * It takes no more solves than `progressLayouts` does.
 */
export const progressThenProven: Score = (view, solver, tile) => {
  const after = provenAfter(view, solver, tile);
  return after === null ? null : [after.progress, after.proven];
};

/**
 * Whether the tile touches no number and its neighbours touch none either.
 * All such tiles with as many neighbours are alike, a corner like any other
 * corner: whatever is counted for one holds for the others. On a board with
 * little open, that is most of the tiles.
 */
export function awayFromNumbers(
  view: BoardView,
  solver: SolverResult,
  tile: TileIndex,
): boolean {
  return (
    solver.frontier[tile] === 0 &&
    neighbours(view, tile).every((next) => solver.frontier[next] === 0)
  );
}

/**
 * `compute`, worked out once for all the tiles away from the numbers
 * (`awayFromNumbers`) that have as many neighbours, since what is counted
 * for one of them holds for the others. Any other tile is computed each
 * time it is asked for.
 */
export function oncePerKind<T>(
  view: BoardView,
  solver: SolverResult,
  compute: (tile: TileIndex) => T,
): (tile: TileIndex) => T {
  const away = new Map<number, T>();
  return (tile) => {
    if (!awayFromNumbers(view, solver, tile)) return compute(tile);
    const around = neighbours(view, tile).length;
    if (away.has(around)) return away.get(around)!;
    const value = compute(tile);
    away.set(around, value);
    return value;
  };
}

/**
 * The tiles of `tied` with the highest score, ascending, or `null` when a
 * score could not be computed. Tiles away from the numbers are scored once
 * for each number of neighbours (`oncePerKind`).
 */
export function bestScored(
  view: BoardView,
  solver: SolverResult,
  tied: readonly TileIndex[],
  score: Score,
): TileIndex[] | null {
  const scoreOf = oncePerKind(view, solver, (tile) =>
    score(view, solver, tile),
  );
  let best: TileIndex[] = [];
  let bestScore: readonly bigint[] | null = null;
  for (const tile of tied) {
    const value = scoreOf(tile);
    if (value === null) return null;
    const order = bestScore === null ? 1 : compareScores(value, bestScore);
    if (order > 0) {
      best = [tile];
      bestScore = value;
    } else if (order === 0) {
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

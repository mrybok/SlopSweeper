import { neighbours } from '../board';
import { solveCounted } from '../solver';
import type { SolverResult } from '../solver';
import { CLOSED, FLAGGED } from '../types';
import type { BoardView } from '../types';
import { awayFromNumbers, provenAfter } from './lookahead';
import { share } from './trade';

/**
 * Counting work for one call of `progressChances`, over all its solves, in
 * the units of `nodeBudget`. Positions from actual play stay far below it.
 */
export const PROGRESS_NODE_BUDGET = 2_000_000;

/**
 * For every tile that could be opened, flagged ones included: the chance
 * that it is safe and that opening it proves another tile safe, so that the
 * move after it is not a guess. `NaN` for the other tiles. This is the
 * progress that `tradeTiles` weighs against safety, as a chance.
 *
 * `solver` is the answer for `view`. `null` when there is nothing to weigh:
 * the answer is not complete, it proves a tile safe (which is then the tile
 * to open, at no risk), or the work ran past `nodeBudget`.
 */
export function progressChances(
  view: BoardView,
  solver: SolverResult,
  nodeBudget: number = PROGRESS_NODE_BUDGET,
): Float64Array | null {
  if (solver.status !== 'ok' || solver.safe.length > 0) return null;
  const options = { budget: { remaining: nodeBudget } };
  const layouts = solveCounted(view, options).layouts;
  if (layouts === null || layouts === 0n) return null;

  const chances = new Float64Array(view.cells.length).fill(Number.NaN);
  const away = new Map<number, number>();
  for (let tile = 0; tile < view.cells.length; tile++) {
    const cell = view.cells[tile];
    if (cell !== CLOSED && cell !== FLAGGED) continue;
    if (solver.probabilities[tile] === 1) {
      chances[tile] = 0;
      continue;
    }
    const around = neighbours(view, tile).length;
    const alike = awayFromNumbers(view, solver, tile);
    const known = alike ? away.get(around) : undefined;
    if (known !== undefined) {
      chances[tile] = known;
      continue;
    }
    const after = provenAfter(view, solver, tile, options);
    if (after === null) return null;
    chances[tile] = share(after.progress, layouts);
    if (alike) away.set(around, chances[tile]!);
  }
  return chances;
}

import { tileCount } from '../board';
import { CLOSED, FLAGGED } from '../types';
import type { BoardView, TileIndex } from '../types';
import { ratio } from './bigmath';
import { combine } from './combine';
import { splitComponents } from './components';
import { countComponent } from './enumerate';
import type { ComponentCounts } from './enumerate';
import { buildFrontier } from './frontier';

export interface SolverResult {
  /**
   * - `ok`: every closed tile has an exact probability.
   * - `partial`: the node budget ran out. Only what propagation proved is
   *   reported; every other closed tile is `NaN`.
   * - `inconsistent`: no mine layout fits the view. Nothing is reported.
   */
  status: 'ok' | 'partial' | 'inconsistent';
  /**
   * P(mine) per tile; `NaN` for open tiles and for tiles not computed.
   * Exactly 0 or 1 only for tiles listed in `safe` or `mines`.
   */
  probabilities: Float64Array;
  /** Per tile: 1 if it is closed and touches an open number. */
  frontier: Uint8Array;
  /**
   * P(mine) shared by every closed tile that touches no open number; `null`
   * if there are none or it was not computed.
   */
  residual: number | null;
  /** Closed tiles that are certainly safe, ascending. */
  safe: TileIndex[];
  /** Closed tiles that are certainly mines, ascending. */
  mines: TileIndex[];
}

export interface SolveOptions {
  /**
   * Upper bound on counting work, in the units of `countComponent`. Past it
   * the result is `partial`. Defaults to `DEFAULT_NODE_BUDGET`.
   */
  readonly nodeBudget?: number;
}

/**
 * About half a second of counting at roughly one microsecond per unit.
 * Positions from actual play need a few thousand units at most; only
 * artificial ones (hundreds of scattered lone numbers on a dense board) get
 * anywhere near this.
 */
export const DEFAULT_NODE_BUDGET = 500_000;

/** Largest double below 1. */
const BELOW_ONE = 1 - Number.EPSILON / 2;

/**
 * `count / total` as a probability. Certainty is decided on the exact
 * integers; an uncertain tile never rounds to exactly 0 or 1.
 */
function probability(count: bigint, total: bigint): number {
  if (count === 0n) return 0;
  if (count === total) return 1;
  return Math.min(Math.max(ratio(count, total), Number.MIN_VALUE), BELOW_ONE);
}

/**
 * Exact mine probability for every closed tile of a view, from the open
 * numbers and the total mine count alone.
 *
 * Flags are ignored: a flagged tile is treated as closed and gets a
 * probability like any other. The view should come from a game in progress;
 * one taken after a loss (showing `MINE` cells) is not meaningful input.
 */
export function solve(
  view: BoardView,
  options: SolveOptions = {},
): SolverResult {
  const size = tileCount(view);
  const front = buildFrontier(view);
  const inconsistent = (): SolverResult => ({
    status: 'inconsistent',
    probabilities: new Float64Array(size).fill(Number.NaN),
    frontier: front.frontier,
    residual: null,
    safe: [],
    mines: [],
  });

  const minesLeft = view.mines - front.mines.length;
  if (front.status === 'inconsistent' || minesLeft < 0) return inconsistent();

  const probabilities = new Float64Array(size).fill(Number.NaN);
  for (const tile of front.safe) probabilities[tile] = 0;
  for (const tile of front.mines) probabilities[tile] = 1;

  const components = splitComponents(front.constraints);
  const budget = { remaining: options.nodeBudget ?? DEFAULT_NODE_BUDGET };
  const counted: ComponentCounts[] = [];
  for (const component of components) {
    const result = countComponent(component, budget);
    if (result === null) {
      return {
        status: 'partial',
        probabilities,
        frontier: front.frontier,
        residual: null,
        safe: front.safe,
        mines: front.mines,
      };
    }
    counted.push(result);
  }

  const { total, weights, residual } = combine(
    counted.map((component) => component.counts),
    front.unconstrainedCount,
    minesLeft,
  );
  if (total === 0n) return inconsistent();

  components.forEach((component, c) => {
    const mineLayouts = counted[c]!.marginals(weights[c]!);
    component.tiles.forEach((tile, position) => {
      probabilities[tile] = probability(mineLayouts[position]!, total);
    });
  });

  const residualProbability =
    front.unconstrainedCount > 0 ? probability(residual, total) : null;

  // The count can settle tiles that propagation could not, on or off the
  // frontier, so the lists are rebuilt from the final values.
  const safe: TileIndex[] = [];
  const mines: TileIndex[] = [];
  for (let index = 0; index < size; index++) {
    const cell = view.cells[index];
    if (cell !== CLOSED && cell !== FLAGGED) continue;
    if (front.frontier[index] === 0) {
      probabilities[index] = residualProbability ?? Number.NaN;
    }
    if (probabilities[index] === 0) safe.push(index);
    else if (probabilities[index] === 1) mines.push(index);
  }

  return {
    status: 'ok',
    probabilities,
    frontier: front.frontier,
    residual: residualProbability,
    safe,
    mines,
  };
}

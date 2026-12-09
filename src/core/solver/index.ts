import { tileCount } from '../board';
import { isCovered } from '../types';
import type { BoardView, TileIndex } from '../types';
import { ratio } from './bigmath';
import { combine } from './combine';
import { splitComponents } from './components';
import type { Component } from './components';
import { countComponent } from './enumerate';
import type { ComponentCounts } from './enumerate';
import { buildFrontier } from './frontier';

export { listLayouts } from './layouts';
export type { ListOptions } from './layouts';

export interface SolverResult {
  /**
   * - `ok`: every closed tile has an exact probability.
   * - `partial`: the node budget ran out before every component was counted.
   *   Only what holds whatever the uncounted ones contain is reported (see
   *   `settleAlone`); every other closed tile is `NaN`.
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

/**
 * Whether the next move has to be a guess, and the answer is fit to choose
 * one by: it is complete (`ok`) and proves no tile safe.
 */
export function needsGuess(result: SolverResult): boolean {
  return result.status === 'ok' && result.safe.length === 0;
}

/** A solve, and the number of mine layouts it was counted over. */
export interface CountedResult {
  readonly result: SolverResult;
  /**
   * How many mine layouts of the whole board fit the view: `0n` when the
   * result is `inconsistent`, `null` when it is `partial` (not counted).
   */
  readonly layouts: bigint | null;
}

export interface SolveOptions {
  /**
   * Upper bound on counting work, in the units of `countComponent`. Past it
   * the result is `partial`. Defaults to `DEFAULT_NODE_BUDGET`.
   */
  readonly nodeBudget?: number;
  /**
   * A budget to draw on in place of `nodeBudget`, for several solves that
   * are to share one: what a solve spends is gone for the next.
   */
  readonly budget?: { remaining: number };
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
 * Fills in what one counted component says on its own, for when another
 * component could not be counted and the board's total is therefore unknown.
 * Returns false if the component has no solution at all.
 *
 * A tile's exact probability weights each solution of its component by the
 * number of ways the rest of the board can take up the remaining mines, and
 * that needs every component. Two things do not depend on the rest:
 *
 * - a tile that is a mine in every solution of its component, or in none;
 * - every tile of a component whose solutions all hold the same number of
 *   mines, because the rest of the board then weights them all alike.
 *
 * This does not use the board's mine count, so it can miss a certainty that
 * only the count gives, but it never reports a wrong one.
 */
function settleAlone(
  component: Component,
  counted: ComponentCounts,
  probabilities: Float64Array,
): boolean {
  let layouts = 0n;
  let mineTotals = 0;
  for (const ways of counted.counts) {
    if (ways === 0n) continue;
    layouts += ways;
    mineTotals++;
  }
  if (layouts === 0n) return false;

  const mineLayouts = counted.marginals(counted.counts.map(() => 1n));
  component.tiles.forEach((tile, position) => {
    const inMine = mineLayouts[position]!;
    if (mineTotals === 1 || inMine === 0n || inMine === layouts) {
      probabilities[tile] = probability(inMine, layouts);
    }
  });
  return true;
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
  return solveCounted(view, options).result;
}

/**
 * `solve`, together with the number of layouts that fit the view. Two views
 * of the same board can be weighed against each other by it: of the layouts
 * that fit a view, the ones in which a closed tile is safe and has `n` mines
 * around it are those that fit the view with that tile open and showing `n`.
 */
export function solveCounted(
  view: BoardView,
  options: SolveOptions = {},
): CountedResult {
  const size = tileCount(view);
  const front = buildFrontier(view);
  const inconsistent = (): CountedResult => ({
    result: {
      status: 'inconsistent',
      probabilities: new Float64Array(size).fill(Number.NaN),
      frontier: front.frontier,
      residual: null,
      safe: [],
      mines: [],
    },
    layouts: 0n,
  });

  const minesLeft = view.mines - front.mines.length;
  if (front.status === 'inconsistent' || minesLeft < 0) return inconsistent();

  const probabilities = new Float64Array(size).fill(Number.NaN);
  for (const tile of front.safe) probabilities[tile] = 0;
  for (const tile of front.mines) probabilities[tile] = 1;

  const components = splitComponents(front.constraints);
  const budget = options.budget ?? {
    remaining: options.nodeBudget ?? DEFAULT_NODE_BUDGET,
  };
  // Smallest first: if the budget runs out, it runs out on the largest
  // components, and the ones before them are already counted.
  const smallestFirst = components.map((_, c) => c);
  smallestFirst.sort(
    (a, b) => components[a]!.tiles.length - components[b]!.tiles.length,
  );
  const counted = new Map<number, ComponentCounts>();
  for (const c of smallestFirst) {
    const result = countComponent(components[c]!, budget);
    if (result === null) break;
    counted.set(c, result);
  }
  const complete = counted.size === components.length;

  let residualProbability: number | null = null;
  let layouts: bigint | null = null;
  if (complete) {
    const { total, weights, residual } = combine(
      components.map((_, c) => counted.get(c)!.counts),
      front.unconstrainedCount,
      minesLeft,
    );
    if (total === 0n) return inconsistent();
    layouts = total;

    components.forEach((component, c) => {
      const mineLayouts = counted.get(c)!.marginals(weights[c]!);
      component.tiles.forEach((tile, position) => {
        probabilities[tile] = probability(mineLayouts[position]!, total);
      });
    });
    if (front.unconstrainedCount > 0) {
      residualProbability = probability(residual, total);
    }
  } else {
    for (const [c, result] of counted) {
      if (!settleAlone(components[c]!, result, probabilities)) {
        return inconsistent();
      }
    }
  }

  // The count can settle tiles that propagation could not, on or off the
  // frontier, so the lists are rebuilt from the final values. Tiles away from
  // the numbers stay unknown when the count was not completed.
  const safe: TileIndex[] = [];
  const mines: TileIndex[] = [];
  for (let index = 0; index < size; index++) {
    const cell = view.cells[index];
    if (!isCovered(cell)) continue;
    if (front.frontier[index] === 0) {
      probabilities[index] = residualProbability ?? Number.NaN;
    }
    if (probabilities[index] === 0) safe.push(index);
    else if (probabilities[index] === 1) mines.push(index);
  }

  return {
    result: {
      status: complete ? 'ok' : 'partial',
      probabilities,
      frontier: front.frontier,
      residual: residualProbability,
      safe,
      mines,
    },
    layouts,
  };
}

import { riskFigure } from '../core/policy/risk';
import type { SolverResult } from '../core/solver';
import type { TileIndex } from '../core/types';

/**
 * What the solver makes of the move that opened a mine, from the position
 * before it:
 *
 * - `certain`: the numbers proved the tile a mine;
 * - `avoidable`: another tile was proven safe;
 * - `unlucky`: a guess was needed, and no tile had a lower figure;
 * - `hint`: a tile with a lower figure was there, but this one was the tile
 *   the hint was showing (the search near the end of a game, or a hint that
 *   goes by another measure than the board);
 * - `better`: a tile with a lower figure was there.
 */
export type VerdictKind =
  'certain' | 'avoidable' | 'unlucky' | 'hint' | 'better';

export interface Verdict {
  readonly kind: VerdictKind;
  /** The chance that the tile was a mine. */
  readonly mine: number;
  /**
   * Whether the tiles are compared by their risk, the chance of a mine
   * weighed against progress, as the board showed them; otherwise by the
   * chance of a mine alone.
   */
  readonly weighed: boolean;
  /** The tile's figure by that measure, from 0 to 1. */
  readonly figure: number;
  /** The lowest figure of any closed tile by that measure. */
  readonly best: number;
  /** How many closed tiles were proven safe. */
  readonly safe: number;
}

/**
 * A figure as a tile prints it, in whole percent. Two tiles are told apart
 * by this and no finer: the board showed the player no more.
 */
export function wholePercent(figure: number): number {
  return Math.round(figure * 100);
}

/**
 * The verdict on opening `tile`, which was a mine. `solver` is the answer
 * for the position before the move, and `progress` its progress chances
 * where the board showed the risk (`null` where it showed the chance of a
 * mine, or nothing), weighed at `safety` percent. `hinted` says whether the
 * tile was the one the hint was showing.
 *
 * `null` when the solver could not count the position: there is nothing
 * exact to say then.
 */
export function verdictOf(
  solver: SolverResult,
  progress: Float64Array | null,
  safety: number,
  tile: TileIndex,
  hinted: boolean,
): Verdict | null {
  if (solver.status !== 'ok') return null;
  const figureOf = (at: TileIndex): number => {
    const mine = solver.probabilities[at]!;
    return progress === null ? mine : riskFigure(mine, progress[at]!, safety);
  };
  // Open tiles have no chance, and so no figure.
  let best = Infinity;
  for (let at = 0; at < solver.probabilities.length; at++) {
    const figure = figureOf(at);
    if (figure < best) best = figure;
  }
  const mine = solver.probabilities[tile]!;
  const figure = figureOf(tile);
  const safe = solver.safe.length;

  let kind: VerdictKind;
  if (mine === 1) kind = 'certain';
  else if (safe > 0) kind = 'avoidable';
  else if (wholePercent(figure) <= wholePercent(best)) kind = 'unlucky';
  else kind = hinted ? 'hint' : 'better';

  return {
    kind,
    mine,
    weighed: progress !== null && safety < 100,
    figure,
    best,
    safe,
  };
}

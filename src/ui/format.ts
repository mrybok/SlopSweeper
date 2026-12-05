import type { SolverResult } from '../core/solver';

/** Shown when the solver gives up on a position. Wording from the original. */
export const GAVE_UP = 'Too many combinations. I cannot help you. 😓';

/** A probability as a percentage with one decimal, like `12.5%`. */
export function formatPercent(probability: number): string {
  return `${(probability * 100).toFixed(1)}%`;
}

/**
 * The navbar's figure: the chance that a tile away from every number holds a
 * mine. `0.0%` until the solver has spoken, a dash when no such tile is left
 * or the figure is unknown.
 */
export function residualText(solver: SolverResult | null): string {
  if (solver === null) return formatPercent(0);
  if (solver.residual === null) return '–';
  return formatPercent(solver.residual);
}

import { winRate } from '../app/results';
import type { Tally } from '../app/results';
import type { SolverResult } from '../core/solver';

/** Shown for a while when the solver could not count part of a position. */
export const GAVE_UP_TITLE = 'The solver gave up 😓';
export const GAVE_UP =
  'Too many combinations: some tiles could not be worked out.';

/** Said of a game in which the solver opened tiles for the player. */
export const TIME_NOT_KEPT = 'Time not kept: the solver opened tiles for you';

/**
 * A risk as the styles take it, in `--risk`: three decimals, which is finer
 * than any two shades the eye can tell apart.
 */
export function riskStyle(risk: number): number {
  return Math.round(risk * 1000) / 1000;
}

/** A probability as a percentage with one decimal, like `12.5%`. */
export function formatPercent(probability: number): string {
  return `${(probability * 100).toFixed(1)}%`;
}

/**
 * The top bar's figure: the chance that a tile away from every number holds a
 * mine. `0.0%` until the solver has spoken, a dash when no such tile is left
 * or the figure is unknown.
 */
export function residualText(solver: SolverResult | null): string {
  if (solver === null) return formatPercent(0);
  if (solver.residual === null) return '–';
  return formatPercent(solver.residual);
}

/**
 * The games won out of those played, with the share as a whole percentage,
 * like `12 of 20 · 60%`. A dash of no games.
 */
export function tallyText(tally: Tally): string {
  const rate = winRate(tally);
  if (rate === null) return '–';
  const games = tally.won + tally.lost;
  return `${tally.won} of ${games} · ${Math.round(rate * 100)}%`;
}

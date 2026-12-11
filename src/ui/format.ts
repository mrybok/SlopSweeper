import { winRate } from '../app/results';
import type { Tally } from '../app/results';
import { wholePercent } from '../app/verdict';
import type { Verdict } from '../app/verdict';
import type { SolverResult } from '../core/solver';

/** Shown for a while when the solver could not count part of a position. */
export const GAVE_UP_TITLE = 'The solver gave up 😓';
export const GAVE_UP =
  'Too many combinations: some tiles could not be worked out.';

/** Said of a game in which the player had the solver play (the `0` key). */
export const NOT_COUNTED = 'Not counted: the solver played for you';

/** Said of a lost game while its last move is still being looked at. */
export const JUDGING = 'Looking at the last move…';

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

/**
 * A figure of a tile that was neither proven safe nor proven a mine, in
 * whole percent as the tile printed it. Such a figure is never nothing and
 * never all, so where it rounds to either it is said to be short of it.
 */
function figureText(figure: number): string {
  const percent = wholePercent(figure);
  if (percent < 1) return 'under 1%';
  if (percent > 99) return 'over 99%';
  return `${percent}%`;
}

/**
 * The verdict on the move that lost a game, in words: what to call it, and
 * the figures behind that. The figures are the ones the board showed: the
 * risk where the tiles were weighed, otherwise the chance of a mine.
 */
export function verdictText(verdict: Verdict): {
  title: string;
  detail: string;
} {
  const mine = figureText(verdict.mine);
  const figure = figureText(verdict.figure);
  const best = figureText(verdict.best);
  switch (verdict.kind) {
    case 'certain':
      return {
        title: 'Avoidable',
        detail: 'The numbers proved this tile a mine.',
      };
    case 'avoidable':
      return {
        title: 'Avoidable',
        detail: `${
          verdict.safe === 1 ? 'A tile was' : `${verdict.safe} tiles were`
        } proven safe. This one was ${mine} likely a mine.`,
      };
    case 'unlucky':
      return {
        title: 'Bad luck',
        detail: verdict.weighed
          ? `No tile had a lower risk than this one: ${figure}.`
          : `No tile was less likely a mine than this one: ${mine}.`,
      };
    case 'hint':
      return {
        title: 'Bad luck',
        detail: `This was the tile of the hint, ${mine} likely a mine.`,
      };
    case 'better':
      return verdict.weighed
        ? {
            title: 'A better tile was there',
            detail: `This one had a risk of ${figure}, the lowest was ${best}.`,
          }
        : {
            title: 'A safer tile was there',
            detail: `This one was ${mine} likely a mine, the safest ${best}.`,
          };
  }
}

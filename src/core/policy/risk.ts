// The weights of safety against progress, and the figure they make of a
// tile. This file is apart from the rest of the policies and imports
// nothing, so that the page can use it without carrying the solver.

/**
 * How many times over a layout counts for a tile that is safe in it. A layout
 * in which opening the tile also proves another tile safe counts once more.
 * So being safe is seven eighths of what a tile is worth and progress the
 * last eighth: a tile is passed over for one that is safe in one layout fewer
 * only if that one makes progress in more than seven layouts more.
 *
 * Measured on a million expert boards at every weight from 1 to 9 and at 19:
 * 7 wins the most games with only the first tile protected, 0.39 points more
 * than the least likely mine; 6 and 8 cannot be told apart from it, 9 gains
 * 0.31 and 19 gains 0.23, at 3 nothing is gained, and from 2 down the rule
 * loses games that the safest tile would have won. When the first tile's
 * neighbours are protected too (`StartRule` `area`) the curve is flatter and
 * its top a little further towards safety: 7 gains 0.24 there, 8 and 9 gain
 * 0.26 and 0.27. One weight is played under both rules, the best under the
 * default.
 */
export const SAFETY_WEIGHT = 7n;

/**
 * How much being safe counts in a hint, in percent, unless the player says
 * otherwise; proving another tile safe counts the rest. Seven to one, the
 * weights of `trade-corner`: 87.5.
 */
export const HINT_SAFETY =
  Number((1000n * SAFETY_WEIGHT) / (SAFETY_WEIGHT + 1n)) / 10;

/**
 * The one figure for a tile when being safe counts `safety` percent and
 * progress the rest; the lower, the better the tile. `mine` is its chance of
 * being a mine and `progress` its chance from `progressChances`. At 100 it is
 * `mine` itself; at 0 it is the chance that the tile is a mine or that
 * opening it proves nothing. `tradeTiles` with the same weights takes the
 * tiles with the lowest figure.
 */
export function riskFigure(
  mine: number,
  progress: number,
  safety: number,
): number {
  if (safety >= 100) return mine;
  return (safety * mine + (100 - safety) * (1 - progress)) / 100;
}

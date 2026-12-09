// The weights of safety against progress, and the figure they make of a
// tile. This file is apart from the rest of the policies and imports
// nothing, so that the page can use it without carrying the solver.

/**
 * How many times over a layout counts for a tile that is safe in it. A layout
 * in which opening the tile also proves another tile safe counts once more.
 * So being safe is nine tenths of what a tile is worth and progress the last
 * tenth: a tile is passed over for one that is safe in one layout fewer only
 * if that one makes progress in more than nine layouts more.
 *
 * Measured on expert boards: weights of about 6 and of 9 gain alike, 19
 * gains less, at 4 the gain is no longer clear, and from about 2 down the
 * rule loses games that the safest tile would have won. That is with only the
 * first tile protected. When its neighbours are too (`StartRule` `area`) the
 * weight was not chosen again: 9 still gains, less; 19 gains as much, and
 * about 6 nothing clear.
 */
export const SAFETY_WEIGHT = 9n;

/**
 * How much being safe counts in a hint, in percent, unless the player says
 * otherwise; proving another tile safe counts the rest. Nine to one, the
 * weights of `trade-corner`.
 */
export const HINT_SAFETY = Number(
  (100n * SAFETY_WEIGHT) / (SAFETY_WEIGHT + 1n),
);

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

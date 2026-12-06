/**
 * The one figure for a tile when being safe counts `safety` percent and
 * progress the rest; the lower, the better the tile. `mine` is its chance of
 * being a mine and `progress` its chance from `progressChances`. At 100 it is
 * `mine` itself; at 0 it is the chance that the tile is a mine or that
 * opening it proves nothing. `tradeTiles` with the same weights takes the
 * tiles with the lowest figure.
 *
 * Apart from the rest of the policies, and importing nothing, so that the
 * page can use it without carrying the solver.
 */
export function riskFigure(
  mine: number,
  progress: number,
  safety: number,
): number {
  if (safety >= 100) return mine;
  return (safety * mine + (100 - safety) * (1 - progress)) / 100;
}

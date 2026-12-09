import { needsGuess, solveCounted } from '../solver';
import type { SolverResult } from '../solver';
import { CLOSED } from '../types';
import type { BoardView, TileIndex } from '../types';
import { oncePerKind, provenAfter } from './lookahead';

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
 * `part / whole` for counts too large to be turned into floats first.
 *
 * `ratio` in `solver/bigmath.ts` does the same division and rounds where
 * this cuts off, so the two can differ in the last bit. They are kept apart
 * on purpose: the figure on a tile is made from this one, and with `ratio`
 * a tile whose risk lies exactly between two whole percents would show the
 * other one (seen twice in some fifty thousand figures tried).
 */
export function share(part: bigint, whole: bigint): number {
  return Number((part << 53n) / whole) / 2 ** 53;
}

/** The worth of a tile from what opening it leads to (`provenAfter`). */
function worth(
  after: { safe: bigint; progress: bigint },
  safetyWeight: bigint,
  progressWeight: bigint,
): bigint {
  return safetyWeight * after.safe + progressWeight * after.progress;
}

/**
 * What a tile is worth, as a number of layouts: `safetyWeight` for each
 * layout in which it is safe, and `progressWeight` more for each of those in
 * which opening it proves another tile safe. Only the ratio of the two
 * weights matters. `null` when a count could not be completed.
 */
export function tradeWorth(
  view: BoardView,
  solver: SolverResult,
  tile: TileIndex,
  safetyWeight: bigint = SAFETY_WEIGHT,
  progressWeight: bigint = 1n,
): bigint | null {
  const after = provenAfter(view, solver, tile);
  return after === null ? null : worth(after, safetyWeight, progressWeight);
}

/**
 * The tiles worth the most by `tradeWorth`, ascending. Unlike the other rules
 * this one looks at every tile and may pass over the safest for one that is a
 * little less safe and far more likely to tell something. Games with many
 * layouts left are won slightly more often this way than by the safest tile
 * with progress only deciding among equals.
 *
 * With no weight on safety at all, the safer of two tiles worth the same is
 * still the one taken: safety then counts for less than any progress, not
 * for nothing. Otherwise a tile that tells nothing would be as good as any
 * other, a likely mine included.
 *
 * `solver` is the answer for `view`. `null` when it is not complete, when it
 * proves a tile safe (there is nothing to trade then), or when a count could
 * not be completed.
 */
export function tradeTiles(
  view: BoardView,
  solver: SolverResult,
  safetyWeight: bigint = SAFETY_WEIGHT,
  progressWeight: bigint = 1n,
): TileIndex[] | null {
  if (!needsGuess(solver)) return null;
  const layouts = solveCounted(view).layouts;
  if (layouts === null || layouts === 0n) return null;

  const candidates: { tile: TileIndex; safe: number }[] = [];
  for (let tile = 0; tile < view.cells.length; tile++) {
    if (view.cells[tile] !== CLOSED) continue;
    const safe = 1 - solver.probabilities[tile]!;
    if (safe > 0) candidates.push({ tile, safe });
  }
  // The safest first: a tile is worth no more than if it made progress
  // whenever it is safe, so the search stops at the first tile that cannot
  // be worth as much as the best so far.
  candidates.sort((a, b) => b.safe - a.safe || a.tile - b.tile);
  const most = (safetyWeight + progressWeight) * layouts;
  const safetyBreaksTies = safetyWeight === 0n;

  const afterOpening = oncePerKind(view, solver, (tile) =>
    provenAfter(view, solver, tile),
  );
  let best: TileIndex[] = [];
  let bestWorth = -1n;
  let bestSafe = -1n;
  for (const { tile, safe } of candidates) {
    // `safe` is a rounded figure; the margin keeps a tile that is exactly as
    // good as the best from being cut off by the rounding.
    if (bestWorth > 0n && safe < share(bestWorth, most) - 1e-9) break;
    const after = afterOpening(tile);
    if (after === null) return null;
    const value = worth(after, safetyWeight, progressWeight);
    const better =
      value > bestWorth ||
      (value === bestWorth && safetyBreaksTies && after.safe > bestSafe);
    if (better) {
      best = [tile];
      bestWorth = value;
      bestSafe = after.safe;
    } else if (
      value === bestWorth &&
      (!safetyBreaksTies || after.safe === bestSafe)
    ) {
      best.push(tile);
    }
  }
  if (best.length === 0) return null;
  best.sort((a, b) => a - b);
  return best;
}

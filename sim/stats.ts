export interface Interval {
  low: number;
  high: number;
}

/** Two-sided 95% point of the normal distribution. */
const Z95 = 1.959963984540054;

/** Wilson score interval, 95%, for a proportion of `wins` in `games`. */
export function wilson(wins: number, games: number): Interval {
  if (games === 0) return { low: 0, high: 1 };
  const p = wins / games;
  const z2 = Z95 * Z95;
  const scale = 1 + z2 / games;
  const centre = (p + z2 / (2 * games)) / scale;
  const half =
    (Z95 * Math.sqrt((p * (1 - p)) / games + z2 / (4 * games * games))) / scale;
  // With no wins the lower end is exactly 0 and with every game won the upper
  // end is exactly 1; the arithmetic lands a hair off.
  return {
    low: wins === 0 ? 0 : centre - half,
    high: wins === games ? 1 : centre + half,
  };
}

/** How two policies fared on the same games. */
export interface PairCounts {
  both: number;
  onlyA: number;
  onlyB: number;
  neither: number;
}

/** `a` and `b` hold 1 for a win and 0 for a loss, game by game. */
export function pairCounts(a: Uint8Array, b: Uint8Array): PairCounts {
  if (a.length !== b.length) {
    throw new RangeError(
      `paired results differ in length: ${a.length} and ${b.length}`,
    );
  }
  const counts: PairCounts = { both: 0, onlyA: 0, onlyB: 0, neither: 0 };
  for (let game = 0; game < a.length; game++) {
    if (a[game] === 1) {
      if (b[game] === 1) counts.both++;
      else counts.onlyA++;
    } else if (b[game] === 1) counts.onlyB++;
    else counts.neither++;
  }
  return counts;
}

/**
 * Win rate of A minus win rate of B over the same games, with a 95%
 * interval. Only the games one of them won and the other lost move it.
 *
 * The interval is the Wald interval for a difference of paired proportions,
 * computed after adding half a game to each of the four cells. Without that
 * it has no width when the policies never disagree, however few the games.
 */
export function pairedDifference(counts: PairCounts): {
  difference: number;
  interval: Interval;
} {
  const games = counts.both + counts.onlyA + counts.onlyB + counts.neither;
  if (games === 0) return { difference: 0, interval: { low: -1, high: 1 } };
  const a = counts.onlyA + 0.5;
  const b = counts.onlyB + 0.5;
  const n = games + 2;
  const centre = (a - b) / n;
  const half = (Z95 * Math.sqrt(a + b - ((a - b) * (a - b)) / n)) / n;
  return {
    difference: (counts.onlyA - counts.onlyB) / games,
    interval: {
      low: Math.max(-1, centre - half),
      high: Math.min(1, centre + half),
    },
  };
}

/**
 * Exact McNemar test: the two-sided probability of a split at least as
 * uneven as `onlyA` against `onlyB`, if either policy were equally likely to
 * be the one that won a game they disagree on.
 */
export function mcnemarExact(onlyA: number, onlyB: number): number {
  const n = onlyA + onlyB;
  const k = Math.min(onlyA, onlyB);
  // Sum of C(n, i) / 2^n for i from 0 to k, built up in logarithms.
  let logTerm = -n * Math.LN2;
  let tail = 0;
  for (let i = 0; i <= k; i++) {
    tail += Math.exp(logTerm);
    logTerm += Math.log((n - i) / (i + 1));
  }
  return Math.min(1, 2 * tail);
}

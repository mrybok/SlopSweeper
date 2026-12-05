import { neighbours, tileCount } from '../../board';
import { CLOSED, FLAGGED, MINE } from '../../types';
import type { BoardView } from '../../types';

/** Above this many closed tiles the enumeration is refused. */
export const ORACLE_MAX_CLOSED = 22;

export interface OracleResult {
  /** Number of mine placements consistent with the view. */
  readonly total: bigint;
  /** Per tile: in how many of those placements it holds a mine. 0 for open tiles. */
  readonly mineCounts: bigint[];
}

function popcount(value: number): number {
  let x = value - ((value >>> 1) & 0x55555555);
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return Math.imul((x + (x >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
}

/**
 * Ground truth by exhaustion, written to be obviously right rather than fast:
 * tries every way to put exactly `view.mines` mines on the closed tiles
 * (flagged ones included) and keeps those in which every open number sees
 * exactly that many mines. `P(tile) = mineCounts[tile] / total`.
 *
 * It shares no code with the solver beyond `neighbours`. Throws above
 * `ORACLE_MAX_CLOSED` closed tiles and on views taken after a loss.
 */
export function bruteForce(view: BoardView): OracleResult {
  const size = tileCount(view);
  const closed: number[] = [];
  const bitOf = new Map<number, number>();
  for (let index = 0; index < size; index++) {
    const cell = view.cells[index]!;
    if (cell === MINE) throw new Error('view shows mines; the game is over');
    if (cell === CLOSED || cell === FLAGGED) {
      bitOf.set(index, closed.length);
      closed.push(index);
    }
  }
  const n = closed.length;
  if (n > ORACLE_MAX_CLOSED) {
    throw new Error(
      `${n} closed tiles is too many to enumerate (limit ${ORACLE_MAX_CLOSED})`,
    );
  }

  // One (bitmask of closed neighbours, required count) pair per open tile.
  const checks: { mask: number; count: number }[] = [];
  for (let index = 0; index < size; index++) {
    const cell = view.cells[index]!;
    if (cell < 0) continue;
    let mask = 0;
    for (const next of neighbours(view, index)) {
      const bit = bitOf.get(next);
      if (bit !== undefined) mask |= 1 << bit;
    }
    checks.push({ mask, count: cell });
  }

  let total = 0;
  const counts = Array.from({ length: n }, () => 0);
  const visit = (placement: number): void => {
    for (const check of checks) {
      if (popcount(placement & check.mask) !== check.count) return;
    }
    total++;
    for (let bit = 0; bit < n; bit++) {
      if ((placement & (1 << bit)) !== 0) counts[bit] = counts[bit]! + 1;
    }
  };

  const k = view.mines;
  if (k === 0) {
    visit(0);
  } else if (Number.isInteger(k) && k > 0 && k <= n) {
    // Gosper's hack: every n-bit number with exactly k bits set, ascending.
    const limit = 2 ** n;
    let placement = 2 ** k - 1;
    while (placement < limit) {
      visit(placement);
      const lowest = placement & -placement;
      const ripple = placement + lowest;
      placement = (((ripple ^ placement) >>> 2) / lowest) | ripple;
    }
  }

  const mineCounts = Array.from({ length: size }, () => 0n);
  closed.forEach((index, bit) => {
    mineCounts[index] = BigInt(counts[bit]!);
  });
  return { total: BigInt(total), mineCounts };
}

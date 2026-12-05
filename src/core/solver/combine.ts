import { binomialRow } from './bigmath';

export interface Combined {
  /** Number of mine layouts of the whole board consistent with the view. */
  readonly total: bigint;
  /**
   * Per component `c`, `weights[c][k]`: number of ways to complete the rest
   * of the board (the other components and the unconstrained tiles) when
   * component `c` holds exactly `k` mines. So for every `c`,
   * `Σ_k counts[c][k] · weights[c][k] === total`.
   */
  readonly weights: bigint[][];
  /**
   * Number of those layouts in which one given unconstrained tile is a mine.
   * 0 when there are no unconstrained tiles.
   */
  readonly residual: bigint;
}

/** Product of two polynomials, dropping terms above `maxDegree`. */
function multiply(
  a: readonly bigint[],
  b: readonly bigint[],
  maxDegree: number,
): bigint[] {
  const length = Math.min(a.length + b.length - 1, maxDegree + 1);
  const product = Array.from({ length: Math.max(length, 0) }, () => 0n);
  a.forEach((x, i) => {
    if (x === 0n) return;
    for (let j = 0; j < b.length && i + j < length; j++) {
      product[i + j] = product[i + j]! + x * b[j]!;
    }
  });
  return product;
}

/**
 * Ties the components together through the total mine count.
 *
 * `counts[c][k]` is the number of solutions of component `c` with `k` mines.
 * The components are independent of each other except that all of them,
 * together with the `unconstrained` tiles (closed tiles next to no number),
 * must hold exactly `minesLeft` mines. Whatever the components leave over can
 * go on the unconstrained tiles in `C(unconstrained, leftover)` ways.
 *
 * The cost is linear in the number of components: one pass forwards building
 * the mine-count distribution of the first `c` components, one pass backwards
 * building the number of ways to finish after them.
 */
export function combine(
  counts: readonly (readonly bigint[])[],
  unconstrained: number,
  minesLeft: number,
): Combined {
  const n = counts.length;
  if (minesLeft < 0) {
    return { total: 0n, weights: counts.map(() => []), residual: 0n };
  }

  // before[c][t]: ways for components 0..c-1 to hold t mines between them.
  const before: bigint[][] = [[1n]];
  for (let c = 0; c < n; c++) {
    before.push(multiply(before[c]!, counts[c]!, minesLeft));
  }

  // after[c][t]: ways to fill components c..n-1 and the unconstrained tiles,
  // given that components 0..c-1 hold t mines.
  const choose = binomialRow(unconstrained);
  const after: bigint[][] = Array.from({ length: n + 1 }, () => []);
  after[n] = before[n]!.map((_, t) => choose[minesLeft - t] ?? 0n);
  for (let c = n - 1; c >= 0; c--) {
    const later = after[c + 1]!;
    after[c] = before[c]!.map((_, t) => {
      let sum = 0n;
      counts[c]!.forEach((ways, k) => {
        const tail = later[t + k];
        if (ways !== 0n && tail !== undefined) sum += ways * tail;
      });
      return sum;
    });
  }

  const weights = counts.map((own, c) => {
    const earlier = before[c]!;
    const later = after[c + 1]!;
    return own.map((_, k) => {
      let sum = 0n;
      earlier.forEach((ways, t) => {
        const tail = later[t + k];
        if (ways !== 0n && tail !== undefined) sum += ways * tail;
      });
      return sum;
    });
  });

  // Fix one unconstrained tile as a mine: the leftover, less one, goes on the
  // other unconstrained tiles.
  let residual = 0n;
  if (unconstrained > 0) {
    const chooseRest = binomialRow(unconstrained - 1);
    before[n]!.forEach((ways, t) => {
      residual += ways * (chooseRest[minesLeft - t - 1] ?? 0n);
    });
  }

  return { total: after[0]![0] ?? 0n, weights, residual };
}

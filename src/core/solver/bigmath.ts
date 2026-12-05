/** `C(n, 0..n)` as exact integers. Empty for a negative `n`. */
export function binomialRow(n: number): bigint[] {
  if (n < 0) return [];
  const row: bigint[] = [1n];
  for (let r = 1; r <= n; r++) {
    row.push((row[r - 1]! * BigInt(n - r + 1)) / BigInt(r));
  }
  return row;
}

function bitLength(value: bigint): number {
  return value.toString(2).length;
}

/**
 * `numerator / denominator` as a double, for `0 <= numerator` and
 * `0 < denominator`. The quotient is scaled to at least 64 significant bits
 * before rounding, so the result is accurate to full double precision however
 * large the operands or small the ratio.
 */
export function ratio(numerator: bigint, denominator: bigint): number {
  if (numerator === 0n) return 0;
  const shift = Math.max(0, bitLength(denominator) - bitLength(numerator)) + 64;
  const scaled = Number((numerator << BigInt(shift)) / denominator);
  // Two steps, so that neither factor overflows on its own.
  return scaled / 2 ** 64 / 2 ** (shift - 64);
}

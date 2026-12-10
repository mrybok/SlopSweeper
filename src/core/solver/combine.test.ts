import { describe, expect, it } from 'vitest';
import { binomialRow, ratio } from './bigmath';
import { combine } from './combine';

function choose(n: number, r: number): bigint {
  return binomialRow(n)[r] ?? 0n;
}

/**
 * The same quantities by summing over every combination of per-component mine
 * counts. `fixed` pins one component to one count; `spare` is how many
 * unconstrained tiles are still free to take the leftover.
 */
function naiveTotal(
  counts: bigint[][],
  spare: number,
  minesLeft: number,
  fixed?: { component: number; mines: number },
): bigint {
  const walk = (c: number, used: number): bigint => {
    if (c === counts.length) return choose(spare, minesLeft - used);
    if (fixed?.component === c) return walk(c + 1, used + fixed.mines);
    let sum = 0n;
    counts[c]!.forEach((ways, k) => {
      sum += ways * walk(c + 1, used + k);
    });
    return sum;
  };
  return walk(0, 0);
}

describe('binomialRow', () => {
  it('builds rows of Pascal’s triangle', () => {
    expect(binomialRow(0)).toEqual([1n]);
    expect(binomialRow(5)).toEqual([1n, 5n, 10n, 10n, 5n, 1n]);
    expect(binomialRow(-1)).toEqual([]);
  });

  it('stays exact where doubles cannot', () => {
    // C(480, 99), the number of expert boards, has 105 digits.
    const row = binomialRow(480);
    expect(row[99]!.toString()).toHaveLength(105);
    expect(row[99]).toBe(row[381]);
    expect(row[99]! * 381n).toBe(row[100]! * 100n);
  });
});

describe('ratio', () => {
  it('divides exactly representable cases exactly', () => {
    expect(ratio(0n, 7n)).toBe(0);
    expect(ratio(1n, 8n)).toBe(0.125);
    expect(ratio(5n, 12n)).toBe(5 / 12);
    expect(ratio(7n, 7n)).toBe(1);
  });

  it('keeps full precision with huge operands and tiny results', () => {
    const big = 10n ** 400n;
    expect(ratio(big, 3n * big)).toBe(1 / 3);
    expect(ratio(1n, 10n ** 30n)).toBeCloseTo(1e-30, 44);
    expect(ratio(3n, 2n ** 200n)).toBe(3 * 2 ** -200);
  });
});

describe('combine', () => {
  it('with no components is a plain binomial', () => {
    const result = combine([], 12, 5);
    expect(result.total).toBe(792n); // C(12, 5)
    expect(result.residual).toBe(330n); // C(11, 4)
    expect(result.weights).toEqual([]);
  });

  it('weights one component by where the leftover mines can go', () => {
    // One mine (1 way) or two mines (1 way); two spare tiles; M mines left.
    const counts = [[0n, 1n, 1n]];
    const two = combine(counts, 2, 2);
    // 1 mine + 1 of 2 spare (2 ways), or 2 mines + none (1 way).
    expect(two.total).toBe(3n);
    expect(two.weights).toEqual([[1n, 2n, 1n]]);
    expect(two.residual).toBe(1n);

    const four = combine(counts, 2, 4);
    expect(four.total).toBe(1n);
    expect(four.weights).toEqual([[0n, 0n, 1n]]);
    expect(four.residual).toBe(1n);
  });

  it('reports zero layouts when the mines cannot fit', () => {
    expect(combine([[0n, 2n]], 0, 2).total).toBe(0n);
    expect(combine([[0n, 2n]], 3, 0).total).toBe(0n);
    expect(combine([[0n, 2n]], 3, -1).total).toBe(0n);
    expect(combine([[0n]], 3, 1).total).toBe(0n);
    expect(combine([], 2, 3).total).toBe(0n);
    // With more mines proven than the board has, nothing is weighed at all.
    expect(combine([[0n, 2n]], 3, -1)).toEqual({
      total: 0n,
      weights: [[]],
      residual: 0n,
    });
  });

  it('matches a sum over every combination of component counts', () => {
    const cases: { counts: bigint[][]; spare: number; mines: number[] }[] = [
      {
        counts: [
          [0n, 2n],
          [0n, 1n, 1n],
        ],
        spare: 3,
        mines: [0, 1, 2, 3, 4, 5, 6, 7],
      },
      {
        counts: [
          [0n, 3n, 2n],
          [1n, 0n, 4n],
          [0n, 0n, 5n, 1n],
          [0n, 7n],
        ],
        spare: 6,
        mines: [3, 4, 5, 8, 11, 14, 15],
      },
      {
        counts: [
          [0n, 2n, 3n],
          [0n, 0n, 1n],
          [0n, 6n, 1n, 2n],
        ],
        spare: 0,
        mines: [3, 4, 5, 6, 7, 8],
      },
    ];
    for (const { counts, spare, mines } of cases) {
      for (const minesLeft of mines) {
        const result = combine(counts, spare, minesLeft);
        const where = `${counts.length} components, ${spare} spare, ${minesLeft} mines`;
        expect(result.total, where).toBe(naiveTotal(counts, spare, minesLeft));
        counts.forEach((own, c) => {
          let check = 0n;
          own.forEach((ways, k) => {
            const expected = naiveTotal(counts, spare, minesLeft, {
              component: c,
              mines: k,
            });
            expect(result.weights[c]![k], `${where}, weights[${c}][${k}]`).toBe(
              expected,
            );
            check += ways * expected;
          });
          expect(check, where).toBe(result.total);
        });
        const residual =
          spare > 0 ? naiveTotal(counts, spare - 1, minesLeft - 1) : 0n;
        expect(result.residual, `${where}, residual`).toBe(residual);
      }
    }
  });
});

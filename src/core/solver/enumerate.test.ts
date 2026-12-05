import { describe, expect, it } from 'vitest';
import { splitComponents } from './components';
import type { Component } from './components';
import { countComponent } from './enumerate';
import { buildFrontier } from './frontier';
import { parseView } from './testing/ascii';
import { randomPosition } from './testing/randomView';

const plenty = () => ({ remaining: 1_000_000 });

/** Every assignment of the component, tried one by one. */
function exhaust(component: Component): {
  counts: bigint[];
  withMine: bigint[][];
} {
  const n = component.tiles.length;
  const counts = Array.from({ length: n + 1 }, () => 0n);
  // withMine[tile][k]: solutions with k mines in which the tile is one.
  const withMine = Array.from({ length: n }, () =>
    Array.from({ length: n + 1 }, () => 0n),
  );
  for (let assignment = 0; assignment < 2 ** n; assignment++) {
    const isMine = (position: number): number => (assignment >> position) & 1;
    const fits = component.constraints.every(
      (c) => c.vars.reduce((sum, v) => sum + isMine(v), 0) === c.count,
    );
    if (!fits) continue;
    let k = 0;
    for (let position = 0; position < n; position++) k += isMine(position);
    counts[k] = counts[k]! + 1n;
    for (let position = 0; position < n; position++) {
      if (isMine(position) === 1) {
        withMine[position]![k] = withMine[position]![k]! + 1n;
      }
    }
  }
  return { counts, withMine };
}

function expectMatchesExhaustion(component: Component): void {
  const n = component.tiles.length;
  const expected = exhaust(component);
  const actual = countComponent(component, plenty())!;
  for (let k = 0; k <= n; k++) {
    expect(actual.counts[k] ?? 0n, `counts[${k}]`).toBe(expected.counts[k]);
    // A weight of 1 on exactly k mines picks out T[tile][k].
    const unit = Array.from({ length: n + 1 }, (_, i) => (i === k ? 1n : 0n));
    const marginals = actual.marginals(unit);
    for (let position = 0; position < n; position++) {
      expect(marginals[position], `tile ${position}, ${k} mines`).toBe(
        expected.withMine[position]![k],
      );
    }
  }
}

describe('countComponent', () => {
  it('counts two tiles sharing one mine', () => {
    const component: Component = {
      tiles: [0, 2],
      constraints: [{ vars: [0, 1], count: 1 }],
    };
    const result = countComponent(component, plenty())!;
    expect(result.counts).toEqual([0n, 2n]);
    expect(result.marginals([0n, 1n])).toEqual([1n, 1n]);
    expect(result.marginals([0n, 5n])).toEqual([5n, 5n]);
  });

  it('keeps solutions with different mine totals apart', () => {
    // {a, b} = 1 and {b, c} = 1: either b alone, or a and c.
    const component: Component = {
      tiles: [10, 11, 12],
      constraints: [
        { vars: [0, 1], count: 1 },
        { vars: [1, 2], count: 1 },
      ],
    };
    const result = countComponent(component, plenty())!;
    expect(result.counts).toEqual([0n, 1n, 1n]);
    expect(result.marginals([0n, 1n, 0n])).toEqual([0n, 1n, 0n]);
    expect(result.marginals([0n, 0n, 1n])).toEqual([1n, 0n, 1n]);
    expect(result.marginals([0n, 3n, 10n])).toEqual([10n, 3n, 10n]);
  });

  it('reports no solutions for a component that cannot be satisfied', () => {
    // a + b = 1, b + c = 1, a + c = 1 has no 0/1 solution.
    const component: Component = {
      tiles: [0, 1, 2],
      constraints: [
        { vars: [0, 1], count: 1 },
        { vars: [1, 2], count: 1 },
        { vars: [0, 2], count: 1 },
      ],
    };
    const result = countComponent(component, plenty())!;
    expect(result.counts.every((count) => count === 0n)).toBe(true);
    expect(result.marginals([1n, 1n, 1n, 1n])).toEqual([0n, 0n, 0n]);
    expectMatchesExhaustion(component);
  });

  it('matches exhaustion on hand-written views', () => {
    const views = [
      parseView(['.1.1.'], 2),
      parseView(['....', '.21.', '....'], 3),
      parseView(['.....', '.212.', '.....'], 4),
      parseView(['..2..', '.....', '2...2', '.....', '..2..'], 6),
      parseView(['......', '.1221.', '......'], 4),
    ];
    let checked = 0;
    for (const view of views) {
      const frontier = buildFrontier(view);
      for (const component of splitComponents(frontier.constraints)) {
        expectMatchesExhaustion(component);
        checked++;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(views.length);
  });

  it('matches exhaustion on components from random positions', () => {
    let checked = 0;
    let largest = 0;
    for (let seed = 0; seed < 400; seed++) {
      const config = { rows: 6, cols: 6, mines: 6 + (seed % 7) };
      const frontier = buildFrontier(
        randomPosition(config, seed, 2 + (seed % 5)),
      );
      for (const component of splitComponents(frontier.constraints)) {
        if (component.tiles.length > 15) continue;
        expectMatchesExhaustion(component);
        checked++;
        largest = Math.max(largest, component.tiles.length);
      }
    }
    expect(checked).toBeGreaterThan(200);
    expect(largest).toBeGreaterThanOrEqual(10);
  });

  it('counts a long chain with an astronomical number of solutions cheaply', () => {
    // Constraint i says exactly one of tiles 2i, 2i+1, 2i+2 is a mine. The
    // even tiles are shared between neighbours. Solutions correspond to
    // choices of even tiles with no two adjacent ones chosen, which a
    // Fibonacci number counts: F(links + 3).
    const links = 150;
    const component: Component = {
      tiles: Array.from({ length: 2 * links + 1 }, (_, i) => i),
      constraints: Array.from({ length: links }, (_, i) => ({
        vars: [2 * i, 2 * i + 1, 2 * i + 2],
        count: 1,
      })),
    };
    let previous = 0n;
    let fibonacci = 1n; // F(1)
    for (let i = 1; i < links + 3; i++) {
      [previous, fibonacci] = [fibonacci, previous + fibonacci];
    }

    const budget = { remaining: 200_000 };
    const result = countComponent(component, budget)!;
    const total = result.counts.reduce((sum, count) => sum + count, 0n);
    expect(total).toBe(fibonacci);
    expect(total > 10n ** 30n).toBe(true);
    expect(200_000 - budget.remaining).toBeLessThan(100_000);

    // Marginals stay consistent: summing "tile is a mine" over the three
    // tiles of any constraint counts every solution exactly once.
    const ones = result.counts.map(() => 1n);
    const marginals = result.marginals(ones);
    for (const constraint of component.constraints) {
      const sum = constraint.vars.reduce((s, v) => s + marginals[v]!, 0n);
      expect(sum).toBe(total);
    }
  });

  it('returns null when the budget runs out and charges across calls', () => {
    const frontier = buildFrontier(parseView(['.1.1.'], 2));
    const [component] = splitComponents(frontier.constraints);
    expect(countComponent(component!, { remaining: 0 })).toBeNull();

    const budget = plenty();
    countComponent(component!, budget);
    const used = 1_000_000 - budget.remaining;
    expect(used).toBeGreaterThan(0);
    expect(countComponent(component!, { remaining: used })).not.toBeNull();
    expect(countComponent(component!, { remaining: used - 1 })).toBeNull();
  });
});

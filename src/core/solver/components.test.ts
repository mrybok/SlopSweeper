import { describe, expect, it } from 'vitest';
import { splitComponents } from './components';
import { buildFrontier } from './frontier';
import { parseView } from './testing/ascii';

describe('splitComponents', () => {
  it('returns nothing for no constraints', () => {
    expect(splitComponents([])).toEqual([]);
  });

  it('keeps unrelated constraints apart, ordered by smallest tile', () => {
    const components = splitComponents([
      { vars: [5, 6], count: 1 },
      { vars: [1, 2, 3], count: 2 },
    ]);
    expect(components).toEqual([
      { tiles: [1, 2, 3], constraints: [{ vars: [0, 1, 2], count: 2 }] },
      { tiles: [5, 6], constraints: [{ vars: [0, 1], count: 1 }] },
    ]);
  });

  it('merges constraints that share a tile', () => {
    const components = splitComponents([
      { vars: [1, 2], count: 1 },
      { vars: [2, 7], count: 1 },
      { vars: [10, 11], count: 1 },
    ]);
    expect(components).toEqual([
      {
        tiles: [1, 2, 7],
        constraints: [
          { vars: [0, 1], count: 1 },
          { vars: [1, 2], count: 1 },
        ],
      },
      { tiles: [10, 11], constraints: [{ vars: [0, 1], count: 1 }] },
    ]);
  });

  it('merges two groups when a later constraint bridges them', () => {
    const components = splitComponents([
      { vars: [8, 9], count: 1 },
      { vars: [1, 2], count: 1 },
      { vars: [2, 8], count: 1 },
    ]);
    expect(components).toEqual([
      {
        tiles: [1, 2, 8, 9],
        constraints: [
          { vars: [2, 3], count: 1 },
          { vars: [0, 1], count: 1 },
          { vars: [1, 2], count: 1 },
        ],
      },
    ]);
  });

  it('follows long chains', () => {
    const chain = Array.from({ length: 200 }, (_, i) => ({
      vars: [i, i + 1],
      count: 1,
    }));
    const components = splitComponents(chain);
    expect(components).toHaveLength(1);
    expect(components[0]!.tiles).toHaveLength(201);
    expect(components[0]!.constraints).toHaveLength(200);
  });
});

describe('splitComponents on a view', () => {
  it('two far-apart frontiers give two components', () => {
    const { constraints } = buildFrontier(parseView(['.1...1.'], 2));
    expect(splitComponents(constraints)).toEqual([
      { tiles: [0, 2], constraints: [{ vars: [0, 1], count: 1 }] },
      { tiles: [4, 6], constraints: [{ vars: [0, 1], count: 1 }] },
    ]);
  });

  it('a tile seen from both sides joins them', () => {
    const { constraints } = buildFrontier(parseView(['.1.1.'], 2));
    expect(splitComponents(constraints)).toEqual([
      {
        tiles: [0, 2, 4],
        constraints: [
          { vars: [0, 1], count: 1 },
          { vars: [1, 2], count: 1 },
        ],
      },
    ]);
  });
});

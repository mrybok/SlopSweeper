import { describe, expect, it } from 'vitest';
import { buildFrontier, rawConstraints } from './frontier';
import { parseView } from './testing/ascii';

describe('rawConstraints', () => {
  it('gives one constraint per open tile with closed neighbours', () => {
    // Tiles: 0 1 2 / 3 4 5. The mine is at 1.
    const view = parseView(['1..', '11.'], 1);
    expect(rawConstraints(view)).toEqual([
      { vars: [1], count: 1 },
      { vars: [1], count: 1 },
      { vars: [1, 2, 5], count: 1 },
    ]);
  });

  it('skips open tiles with no closed neighbour', () => {
    const view = parseView(['...', '121', '000'], 2);
    expect(rawConstraints(view)).toEqual([
      { vars: [0, 1], count: 1 },
      { vars: [0, 1, 2], count: 2 },
      { vars: [1, 2], count: 1 },
    ]);
  });

  it('keeps a number with no closed neighbour to hold its mines', () => {
    expect(rawConstraints(parseView(['.01'], 1))).toEqual([
      { vars: [0], count: 0 },
      { vars: [], count: 1 },
    ]);
    expect(buildFrontier(parseView(['.01'], 1)).status).toBe('inconsistent');
  });

  it('is empty for a fully closed board', () => {
    expect(rawConstraints(parseView(['..', '..'], 1))).toEqual([]);
  });
});

describe('buildFrontier deductions', () => {
  it('corner 1 with a single closed neighbour: that tile is a mine', () => {
    const result = buildFrontier(parseView(['.1', '11'], 1));
    expect(result.status).toBe('ok');
    expect(result.mines).toEqual([0]);
    expect(result.safe).toEqual([]);
    expect(result.constraints).toEqual([]);
  });

  it('a satisfied number makes its other neighbours safe', () => {
    const result = buildFrontier(parseView(['1..', '11.'], 1));
    expect(result.status).toBe('ok');
    expect(result.mines).toEqual([1]);
    expect(result.safe).toEqual([2, 5]);
    expect(result.constraints).toEqual([]);
    expect([...result.frontier]).toEqual([0, 1, 1, 0, 0, 1]);
    expect(result.unconstrainedCount).toBe(0);
  });

  it('1-1 on an edge: the tiles past the pair are safe', () => {
    // Tiles: 0 1 2 3 / 4 5 6 7. The 1 at 4 sees {0,1}; the 1 at 5 sees {0,1,2,6}.
    const result = buildFrontier(parseView(['....', '11..'], 2));
    expect(result.status).toBe('ok');
    expect(result.safe).toEqual([2, 6]);
    expect(result.mines).toEqual([]);
    expect(result.constraints).toEqual([{ vars: [0, 1], count: 1 }]);
    expect([...result.frontier]).toEqual([1, 1, 1, 0, 0, 0, 1, 0]);
    expect(result.unconstrainedCount).toBe(2);
  });

  it('1-2 on an edge: the third tile is a mine (1-2-1 resolves fully)', () => {
    const result = buildFrontier(parseView(['...', '121', '000'], 2));
    expect(result.status).toBe('ok');
    expect(result.mines).toEqual([0, 2]);
    expect(result.safe).toEqual([1]);
    expect(result.constraints).toEqual([]);
  });

  it('takes a number\u2019s tiles out of a larger set that came before it', () => {
    // The first 1 sees tiles 0, 3, 4 and 5, the second only 4 and 5: the
    // mine is one of those two, so tiles 0 and 3 are safe.
    const result = buildFrontier(parseView(['.11', '...'], 1));
    expect(result.safe).toEqual([0, 3]);
    expect(result.mines).toEqual([]);
    expect(result.constraints).toEqual([{ vars: [4, 5], count: 1 }]);
  });

  it('chains subset deductions to a fixpoint (1-1-1 against a wall)', () => {
    const result = buildFrontier(parseView(['.10', '.10', '.10'], 1));
    expect(result.status).toBe('ok');
    expect(result.mines).toEqual([3]);
    expect(result.safe).toEqual([0, 6]);
    expect(result.constraints).toEqual([]);
  });

  it('keeps what it cannot decide, in a stable order', () => {
    const result = buildFrontier(parseView(['.1.1.'], 2));
    expect(result.status).toBe('ok');
    expect(result.safe).toEqual([]);
    expect(result.mines).toEqual([]);
    expect(result.constraints).toEqual([
      { vars: [0, 2], count: 1 },
      { vars: [2, 4], count: 1 },
    ]);
  });

  it('merges duplicate constraints', () => {
    // All four 1s see exactly the two tiles of the middle column.
    const result = buildFrontier(parseView(['1.1', '1.1'], 1));
    expect(result.constraints).toEqual([{ vars: [1, 4], count: 1 }]);
  });

  it('treats an open zero with closed neighbours as "all safe"', () => {
    const result = buildFrontier(parseView(['0..'], 1));
    expect(result.safe).toEqual([1]);
    expect(result.unconstrainedCount).toBe(1);
  });

  it('reports nothing on a fully closed board', () => {
    const result = buildFrontier(parseView(['...', '...'], 2));
    expect(result).toEqual({
      status: 'ok',
      safe: [],
      mines: [],
      constraints: [],
      frontier: new Uint8Array(6),
      unconstrainedCount: 6,
    });
  });

  it('reports nothing on a fully open board', () => {
    const result = buildFrontier(parseView(['000', '000'], 0));
    expect(result.status).toBe('ok');
    expect(result.constraints).toEqual([]);
    expect(result.unconstrainedCount).toBe(0);
  });
});

describe('buildFrontier and flags', () => {
  it('treats flagged tiles as closed, even wrongly flagged ones', () => {
    const plain = buildFrontier(parseView(['....', '11..'], 2));
    // Tile 2 is provably safe and tile 7 touches nothing; both are flagged.
    const flagged = buildFrontier(parseView(['..F.', '11.F'], 2));
    expect(flagged).toEqual(plain);
  });

  it('does not count a flag towards a number', () => {
    const result = buildFrontier(parseView(['F1.'], 1));
    expect(result.constraints).toEqual([{ vars: [0, 2], count: 1 }]);
    expect(result.mines).toEqual([]);
  });
});

describe('buildFrontier on impossible views', () => {
  it('a number larger than its closed neighbours', () => {
    const result = buildFrontier(parseView(['.3.'], 2));
    expect(result.status).toBe('inconsistent');
    expect(result.safe).toEqual([]);
    expect(result.mines).toEqual([]);
    expect(result.constraints).toEqual([]);
    expect([...result.frontier]).toEqual([1, 0, 1]);
  });

  it('two numbers that disagree about the same tile', () => {
    expect(buildFrontier(parseView(['1.0'], 1)).status).toBe('inconsistent');
  });

  it('a contradiction that only appears after substitution', () => {
    // The 2 makes tiles 0 and 1 mines, which the 1 beside it cannot allow.
    expect(buildFrontier(parseView(['...', '21.'], 2)).status).toBe(
      'inconsistent',
    );
  });

  it('a contradiction that needs several steps', () => {
    // Tiles 0 1 2 / 3 4 5 / 6 7 8. The right column gives {1,4} = 1,
    // {1,4,7} = 2 and {4,7} = 1, so 1 and 7 are mines. The 1 at tile 3 sees
    // both of them.
    const result = buildFrontier(parseView(['..1', '1.2', '..1'], 2));
    expect(result.status).toBe('inconsistent');
  });
});

describe('buildFrontier after a loss', () => {
  it('ignores shown mines: not closed, not a constraint', () => {
    const result = buildFrontier(parseView(['*1.'], 1));
    expect(result.status).toBe('ok');
    expect(result.mines).toEqual([2]);
    expect([...result.frontier]).toEqual([0, 0, 1]);
  });
});

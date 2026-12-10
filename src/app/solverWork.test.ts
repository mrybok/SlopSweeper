import { describe, expect, it } from 'vitest';
import { chanceHintTiles, hintTiles } from '../core/policy/hint';
import { progressChances } from '../core/policy/progress';
import { solve } from '../core/solver';
import { parseView } from '../core/solver/testing/ascii';
import { answer } from './solverWork';

// Tiles 0, 1, 2, 4 and 6 are the least likely mines, and tile 3 wins the
// most games (see hint.test.ts): the two kinds of hint differ here.
const view = parseView(['....', '.2..'], 3);
const result = solve(view);

describe('what the worker answers', () => {
  it('to a solve: the result, and the progress chances only when asked', () => {
    expect(answer({ id: 3, kind: 'solve', view, progress: false })).toEqual({
      id: 3,
      kind: 'solve',
      result,
      progress: null,
    });
    expect(answer({ id: 4, kind: 'solve', view, progress: true })).toEqual({
      id: 4,
      kind: 'solve',
      result,
      progress: progressChances(view, result),
    });
  });

  it('to a hint with a weight of safety: the best move known', () => {
    const tiles = hintTiles(view, result, 90);
    expect(tiles).toEqual([3]);
    expect(answer({ id: 5, kind: 'hint', view, safety: 90 })).toEqual({
      id: 5,
      kind: 'hint',
      tiles,
    });
  });

  it('to a hint without one: a least likely mine, and no other tile', () => {
    const tiles = chanceHintTiles(view, result);
    expect(tiles).not.toContain(3);
    expect(answer({ id: 6, kind: 'hint', view, safety: null })).toEqual({
      id: 6,
      kind: 'hint',
      tiles,
    });
  });
});

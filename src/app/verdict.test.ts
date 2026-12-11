import { describe, expect, it } from 'vitest';
import { reveal, toView } from '../core/game';
import { progressChances } from '../core/policy/progress';
import { solve } from '../core/solver';
import type { SolverResult } from '../core/solver';
import { parseView } from '../core/solver/testing/ascii';
import { gameFromLayout } from '../core/testing/layout';
import type { BoardView, TileIndex } from '../core/types';
import { TIED, TWO_MINES, UNCERTAIN } from './testing/session';
import { verdictOf, wholePercent } from './verdict';

/** The position after opening `tiles` of a layout, one after the other. */
function after(layout: string[], ...tiles: TileIndex[]): BoardView {
  let game = gameFromLayout(layout);
  for (const tile of tiles) game = reveal(game, tile);
  return toView(game);
}

/** An answer of the solver with these chances and nothing proven. */
function chances(...probabilities: number[]): SolverResult {
  return {
    status: 'ok',
    probabilities: Float64Array.from(probabilities),
    frontier: new Uint8Array(probabilities.length),
    residual: null,
    safe: [],
    mines: [],
  };
}

describe('wholePercent', () => {
  it('is the figure a tile prints', () => {
    expect(wholePercent(0)).toBe(0);
    expect(wholePercent(1 / 3)).toBe(33);
    expect(wholePercent(2 / 3)).toBe(67);
    expect(wholePercent(1)).toBe(100);
  });
});

describe('verdictOf', () => {
  it('says nothing of a position the solver could not count', () => {
    const view = parseView(['....', '11..'], 2);
    const partial = solve(view, { nodeBudget: 0 });
    expect(partial.status).toBe('partial');
    expect(verdictOf(partial, null, 100, 0, false)).toBeNull();
  });

  it('calls a tile the numbers proved a mine certain', () => {
    // Tiles 0 and 2 are proven mines, tile 1 is proven safe.
    const solver = solve(after(TWO_MINES, 7));
    expect(verdictOf(solver, null, 100, 0, false)).toEqual({
      kind: 'certain',
      mine: 1,
      weighed: false,
      figure: 1,
      best: 0,
      safe: 1,
    });
  });

  it('calls a guess avoidable while a tile was proven safe', () => {
    // The 2 has its two mines among its eight neighbours: the three tiles
    // away from it are safe.
    const solver = solve(after(['*.*.', '....', '....'], 5));
    expect(verdictOf(solver, null, 100, 0, false)).toEqual({
      kind: 'avoidable',
      mine: 0.25,
      weighed: false,
      figure: 0.25,
      best: 0,
      safe: 3,
    });
    // Also of the tile the hint was showing, which it never is.
    expect(verdictOf(solver, null, 100, 0, true)?.kind).toBe('avoidable');
  });

  it('calls the least likely mine bad luck', () => {
    // Tile 2 is a mine one time in three, every other tile two in three.
    const solver = solve(after(UNCERTAIN, 1, 3));
    const verdict = verdictOf(solver, null, 100, 2, false)!;
    expect(verdict).toMatchObject({ kind: 'unlucky', weighed: false, safe: 0 });
    expect(verdict.mine).toBeCloseTo(1 / 3);
    expect(verdict.figure).toBe(verdict.mine);
    expect(verdict.best).toBe(verdict.mine);
  });

  it('says so when a tile less likely a mine was there', () => {
    const solver = solve(after(UNCERTAIN, 1, 3));
    const verdict = verdictOf(solver, null, 100, 5, false)!;
    expect(verdict).toMatchObject({ kind: 'better', weighed: false, safe: 0 });
    expect(verdict.mine).toBeCloseTo(2 / 3);
    expect(verdict.figure).toBe(verdict.mine);
    expect(verdict.best).toBeCloseTo(1 / 3);
  });

  it('lets the tile of the hint pass for bad luck of its own kind', () => {
    const solver = solve(after(UNCERTAIN, 1, 3));
    expect(verdictOf(solver, null, 100, 5, true)?.kind).toBe('hint');
    // The least likely mine needs no hint to speak for it.
    expect(verdictOf(solver, null, 100, 2, true)?.kind).toBe('unlucky');
  });

  it('goes by the risk where the board showed it', () => {
    // Tiles 2, 3, 6 and 7 are the least likely mines, one in four. Opening
    // 2 or 6 always proves another tile safe, a corner (3 or 7) never does.
    const view = after(TIED, 0);
    const solver = solve(view);
    const progress = progressChances(view, solver)!;

    // By the chance of a mine alone the corner is as good as any tile.
    expect(verdictOf(solver, null, 87.5, 7, false)).toMatchObject({
      kind: 'unlucky',
      weighed: false,
      figure: 0.25,
      best: 0.25,
    });
    // Weighed, it tells nothing: seven parts of 1/4 and one part of 1.
    expect(verdictOf(solver, progress, 87.5, 7, false)).toEqual({
      kind: 'better',
      mine: 0.25,
      weighed: true,
      figure: 0.34375,
      best: 0.25,
      safe: 0,
    });
    expect(verdictOf(solver, progress, 87.5, 6, false)).toMatchObject({
      kind: 'unlucky',
      figure: 0.25,
      best: 0.25,
    });
  });

  it('weighs nothing once safety is all that counts', () => {
    const view = after(TIED, 0);
    const solver = solve(view);
    const progress = progressChances(view, solver)!;
    expect(verdictOf(solver, progress, 100, 7, false)).toMatchObject({
      kind: 'unlucky',
      weighed: false,
      figure: 0.25,
      best: 0.25,
    });
    expect(verdictOf(solver, progress, 97.5, 7, false)?.weighed).toBe(true);
  });

  it('tells two tiles apart only as the board did, by the whole percent', () => {
    // Both print 18%.
    expect(verdictOf(chances(0.184, 0.176, NaN), null, 100, 0, false)).toEqual({
      kind: 'unlucky',
      mine: 0.184,
      weighed: false,
      figure: 0.184,
      best: 0.176,
      safe: 0,
    });
    // 19% against 18%.
    expect(
      verdictOf(chances(0.186, 0.184, NaN), null, 100, 0, false)?.kind,
    ).toBe('better');
    // The lower tile itself.
    expect(
      verdictOf(chances(0.186, 0.184, NaN), null, 100, 1, false)?.kind,
    ).toBe('unlucky');
  });
});

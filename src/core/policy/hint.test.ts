import { describe, expect, it } from 'vitest';
import { solve, solveCounted } from '../solver';
import { parseView } from '../solver/testing/ascii';
import { randomPosition } from '../solver/testing/randomView';
import { ENDGAME_MAX_LAYOUTS, endgameChoice } from './endgame';
import { chanceHintTiles, hintTiles } from './hint';
import { HINT_SAFETY } from './risk';
import { lookaheadTiles, progressLayouts } from './lookahead';
import { borderTiles, safestTiles } from './safest';
import { tradeTiles } from './trade';

describe('chanceHintTiles', () => {
  it('is the proven safe tiles when there are any', () => {
    const view = parseView(['1..', '...'], 1);
    expect(chanceHintTiles(view, solve(view))).toEqual([2, 5]);
  });

  it('is always among the least likely mines, however many layouts are left', () => {
    let guesses = 0;
    let narrowed = 0;
    for (let seed = 0; seed < 150; seed++) {
      const view = randomPosition({ rows: 7, cols: 7, mines: 12 }, seed, 4);
      const solver = solve(view);
      if (solver.status !== 'ok' || solver.safe.length > 0) continue;
      const safest = safestTiles(view, solver);
      const tiles = chanceHintTiles(view, solver);
      expect(tiles.length).toBeGreaterThan(0);
      expect(safest).toEqual(expect.arrayContaining(tiles));
      // What decides among them is the progress rule, and nothing else.
      expect(tiles).toEqual(lookaheadTiles(view, solver, progressLayouts));
      if (tiles.length < safest.length) narrowed++;
      guesses++;
    }
    expect(guesses).toBeGreaterThan(40);
    expect(narrowed).toBeGreaterThan(5);
  });

  it('takes, of equally likely mines, the ones most likely to prove another tile safe', () => {
    // Tiles 2, 3, 6 and 7 are equally likely mines; a corner tells nothing.
    const view = parseView(['1...', '....'], 2);
    const solver = solve(view);
    expect(safestTiles(view, solver)).toEqual([2, 3, 6, 7]);
    expect(chanceHintTiles(view, solver)).toEqual([2, 6]);
  });

  it('keeps to the least likely mines where the search would take another tile', () => {
    // Tile 3 wins more layouts than any other, and is a likelier mine.
    const view = parseView(['....', '.2..'], 3);
    const solver = solve(view);
    expect(hintTiles(view, solver, 100)).toEqual([3]);
    const tiles = chanceHintTiles(view, solver);
    expect(tiles).not.toContain(3);
    expect(safestTiles(view, solver)).toEqual(expect.arrayContaining(tiles));
  });

  it('keeps to them where the weights would take a tile that tells more', () => {
    let passedOver = 0;
    for (let seed = 0; seed < 150; seed++) {
      const view = randomPosition({ rows: 7, cols: 7, mines: 12 }, seed, 4);
      const solver = solve(view);
      if (solver.status !== 'ok' || solver.safe.length > 0) continue;
      if (solveCounted(view).layouts! <= BigInt(ENDGAME_MAX_LAYOUTS)) continue;
      const safest = safestTiles(view, solver);
      if (safest.includes(hintTiles(view, solver)[0]!)) continue;
      expect(safest).toContain(chanceHintTiles(view, solver)[0]);
      passedOver++;
    }
    expect(passedOver).toBeGreaterThan(5);
  });

  it('leaves out flagged tiles', () => {
    const flagged = parseView(['1.F.', '....'], 2);
    expect(chanceHintTiles(flagged, solve(flagged))).toEqual([6]);
    const all = parseView(['FF', '11'], 1);
    expect(chanceHintTiles(all, solve(all))).toEqual([]);
  });

  it('follows the border rule without a complete answer', () => {
    const view = parseView(['1...', '....'], 2);
    expect(chanceHintTiles(view, null)).toEqual(borderTiles(view, null));
    const partial = solve(view, { nodeBudget: 0 });
    expect(partial.status).toBe('partial');
    expect(chanceHintTiles(view, partial)).toEqual(borderTiles(view, partial));
  });
});

describe('hintTiles', () => {
  it('is the proven safe tiles when there are any', () => {
    // Tiles 2 and 5 are safe.
    const view = parseView(['1..', '...'], 1);
    expect(hintTiles(view, solve(view))).toEqual([2, 5]);
  });

  it('is the tiles worth the most by safety and progress, while many layouts are left', () => {
    const view = parseView(
      ['1.....', '......', '......', '......', '......', '......'],
      8,
    );
    const solver = solve(view);
    expect(endgameChoice(view)).toBeNull();
    const tiles = hintTiles(view, solver);
    expect(tiles).toEqual(tradeTiles(view, solver));
    expect(tiles.length).toBeGreaterThan(1);
    expect(safestTiles(view, solver)).toEqual(expect.arrayContaining(tiles));
  });

  it('may pass over the least likely mines for a tile that tells more', () => {
    // Positions with too many layouts for the endgame search.
    let passedOver = 0;
    for (let seed = 0; seed < 150; seed++) {
      const view = randomPosition({ rows: 7, cols: 7, mines: 12 }, seed, 4);
      const solver = solve(view);
      if (solver.status !== 'ok' || solver.safe.length > 0) continue;
      if (solveCounted(view).layouts! <= BigInt(ENDGAME_MAX_LAYOUTS)) continue;
      const tiles = hintTiles(view, solver);
      expect(tiles).toEqual(tradeTiles(view, solver));
      if (!safestTiles(view, solver).includes(tiles[0]!)) passedOver++;
    }
    expect(passedOver).toBeGreaterThan(5);
  });

  it('is those of them that win the most layouts, once few are left', () => {
    const view = parseView(['1...', '....'], 2);
    const solver = solve(view);
    expect(tradeTiles(view, solver)).toEqual([2, 6]);
    expect(endgameChoice(view)).not.toBeNull();
    expect(hintTiles(view, solver)).toEqual([2, 6]);
    // A coin flip: either tile.
    const coinFlip = parseView(['..', '11'], 1);
    expect(hintTiles(coinFlip, solve(coinFlip))).toEqual([0, 1]);
  });

  it('is the tile that wins more layouts than any of them, likelier mine or not', () => {
    // Tiles 3 and 7 are mines half the time, the others two times in five,
    // but what tile 3 shows sorts out more (see endgame.test.ts).
    const view = parseView(['....', '.2..'], 3);
    const solver = solve(view);
    expect(safestTiles(view, solver)).toEqual([0, 1, 2, 4, 6]);
    expect(hintTiles(view, solver)).toEqual([3]);
  });

  it('weighs safety seven to one unless told otherwise', () => {
    expect(HINT_SAFETY).toBe(87.5);
    for (let seed = 0; seed < 60; seed++) {
      const view = randomPosition({ rows: 7, cols: 7, mines: 12 }, seed, 4);
      const solver = solve(view);
      expect(hintTiles(view, solver, 87.5)).toEqual(hintTiles(view, solver));
    }
  });

  it('takes a weight with a decimal as the ratio it is', () => {
    let checked = 0;
    for (let seed = 0; seed < 150; seed++) {
      const view = randomPosition({ rows: 7, cols: 7, mines: 12 }, seed, 4);
      const solver = solve(view);
      if (solver.status !== 'ok' || solver.safe.length > 0) continue;
      if (solveCounted(view).layouts! <= BigInt(ENDGAME_MAX_LAYOUTS)) continue;
      // 87.5 to 12.5 is seven to one, and 62.5 to 37.5 five to three.
      expect(hintTiles(view, solver, 87.5)).toEqual(
        tradeTiles(view, solver, 7n, 1n),
      );
      expect(hintTiles(view, solver, 62.5)).toEqual(
        tradeTiles(view, solver, 5n, 3n),
      );
      checked++;
    }
    expect(checked).toBeGreaterThan(20);
  });

  it('goes by the weight it is given, while many layouts are left', () => {
    let checked = 0;
    let differ = 0;
    for (let seed = 0; seed < 150; seed++) {
      const view = randomPosition({ rows: 7, cols: 7, mines: 12 }, seed, 4);
      const solver = solve(view);
      if (solver.status !== 'ok' || solver.safe.length > 0) continue;
      if (solveCounted(view).layouts! <= BigInt(ENDGAME_MAX_LAYOUTS)) continue;
      for (const safety of [0, 50, 95]) {
        expect(hintTiles(view, solver, safety)).toEqual(
          tradeTiles(view, solver, BigInt(safety), BigInt(100 - safety)),
        );
      }
      // With nothing on progress it still decides among the safest tiles.
      const safest = lookaheadTiles(view, solver, progressLayouts);
      expect(hintTiles(view, solver, 100)).toEqual(safest);
      if (String(hintTiles(view, solver, 0)) !== String(safest)) differ++;
      checked++;
    }
    expect(checked).toBeGreaterThan(20);
    expect(differ).toBeGreaterThan(5);
  });

  it('leaves the choice to the search once few layouts are left, whatever the weight', () => {
    const view = parseView(['....', '.2..'], 3);
    for (const safety of [0, 50, 90, 100]) {
      expect(hintTiles(view, solve(view), safety)).toEqual([3]);
    }
  });

  it('leaves out flagged tiles', () => {
    const flagged = parseView(['1.F.', '....'], 2);
    expect(hintTiles(flagged, solve(flagged))).toEqual([6]);
    const other = parseView(['...F', '.2..'], 3);
    expect(hintTiles(other, solve(other))).toEqual([7]);
    // Nothing that could be opened is left unflagged.
    const all = parseView(['FF', '11'], 1);
    expect(hintTiles(all, solve(all))).toEqual([]);
  });

  it('follows the border rule without a complete answer', () => {
    const view = parseView(['1...', '....'], 2);
    expect(hintTiles(view, null)).toEqual(borderTiles(view, null));
    const partial = solve(view, { nodeBudget: 0 });
    expect(partial.status).toBe('partial');
    expect(hintTiles(view, partial)).toEqual(borderTiles(view, partial));
  });
});

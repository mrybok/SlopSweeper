import { describe, expect, it } from 'vitest';
import { solve, solveCounted } from '../solver';
import { parseView } from '../solver/testing/ascii';
import { randomPosition } from '../solver/testing/randomView';
import { ENDGAME_MAX_LAYOUTS, endgameChoice } from './endgame';
import { hintTiles } from './hint';
import { borderTiles, safestTiles } from './safest';
import { tradeTiles } from './trade';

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

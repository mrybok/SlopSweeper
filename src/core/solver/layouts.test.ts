import { describe, expect, it } from 'vitest';
import { tileCount } from '../board';
import { CLOSED, FLAGGED } from '../types';
import type { BoardConfig, BoardView } from '../types';
import { solveCounted } from './index';
import { listLayouts } from './layouts';
import { formatView, parseView } from './testing/ascii';
import { bruteForce } from './testing/oracle';
import { randomPosition } from './testing/randomView';

const ALL = { maxLayouts: 1_000_000 };

function closedCount(view: BoardView): number {
  return view.cells.filter((cell) => cell === CLOSED || cell === FLAGGED)
    .length;
}

/**
 * Checks the listing against the oracle: as many layouts as it counts, no
 * layout twice, each with the board's mines on closed tiles only, and each
 * tile a mine in as many layouts as the oracle says. Returns the count.
 */
function expectMatchesOracle(view: BoardView): number {
  const where = formatView(view).join('/');
  const layouts = listLayouts(view, ALL);
  const { total, mineCounts } = bruteForce(view);
  expect(layouts, where).not.toBeNull();
  expect(BigInt(layouts!.length), where).toBe(total);
  expect(new Set(layouts!.map((layout) => layout.join(''))).size, where).toBe(
    layouts!.length,
  );
  for (let tile = 0; tile < tileCount(view); tile++) {
    const cell = view.cells[tile];
    const closed = cell === CLOSED || cell === FLAGGED;
    const inMine = layouts!.filter((layout) => layout[tile] === 1).length;
    if (!closed) expect(inMine, where).toBe(0);
    expect(BigInt(inMine), where).toBe(mineCounts[tile]);
  }
  for (const layout of layouts!) {
    expect(
      layout.reduce((sum, mine) => sum + mine, 0),
      where,
    ).toBe(view.mines);
  }
  return layouts!.length;
}

describe('listLayouts', () => {
  it('lists the layouts of a small view', () => {
    // One mine next to the 1 (tile 1), the other on tile 2 or tile 3.
    const view = parseView(['1...'], 2);
    expect(listLayouts(view, ALL)!.map((layout) => [...layout])).toEqual([
      [0, 1, 0, 1],
      [0, 1, 1, 0],
    ]);
  });

  it('agrees with the oracle on random small positions', () => {
    const sizes: [number, number][] = [
      [1, 7],
      [2, 2],
      [2, 4],
      [3, 3],
      [3, 4],
      [3, 5],
      [4, 4],
      [4, 5],
    ];
    let views = 0;
    let severalLayouts = 0;
    for (const [rows, cols] of sizes) {
      const tiles = rows * cols;
      for (let mines = 0; mines <= Math.floor(tiles * 0.5); mines++) {
        const config: BoardConfig = { rows, cols, mines };
        for (let seed = 0; seed < 30; seed++) {
          const view = randomPosition(config, seed * 104729 + tiles, seed % 9);
          // Enough tiles for thousands of layouts, few enough to stay quick.
          if (closedCount(view) > 16) continue;
          if (expectMatchesOracle(view) > 1) severalLayouts++;
          views++;
        }
      }
    }
    expect(views).toBeGreaterThan(1200);
    expect(severalLayouts).toBeGreaterThan(500);
  });

  it('agrees with the count of the solver on larger positions', () => {
    let listed = 0;
    for (let seed = 0; seed < 60; seed++) {
      const config: BoardConfig = { rows: 8, cols: 8, mines: 8 + (seed % 5) };
      const view = randomPosition(config, seed, 30 + (seed % 20));
      const counted = solveCounted(view).layouts!;
      const layouts = listLayouts(view, { maxLayouts: 5000 });
      if (counted > 5000n) {
        expect(layouts).toBeNull();
      } else {
        expect(BigInt(layouts!.length)).toBe(counted);
        listed++;
      }
    }
    expect(listed).toBeGreaterThan(20);
  });

  it('is empty for a view that no layout can produce', () => {
    const impossible = [
      parseView(['.3.'], 2),
      parseView(['.1.'], 2),
      parseView(['2.', '..'], 1),
      parseView(['.10', '.10', '.10'], 0),
      parseView(['..'], 3),
      parseView(['00'], 1),
      parseView(['.01'], 1),
    ];
    for (const view of impossible) {
      expect(listLayouts(view, ALL), formatView(view).join('/')).toEqual([]);
    }
  });

  it('agrees with the oracle when the mine count is wrong for the numbers', () => {
    let impossible = 0;
    for (let seed = 0; seed < 200; seed++) {
      const config: BoardConfig = { rows: 4, cols: 4, mines: 2 + (seed % 5) };
      const view = randomPosition(config, seed, 1 + (seed % 4));
      for (const delta of [-2, -1, 1, 2]) {
        const mines = view.mines + delta;
        if (mines < 0) continue;
        if (expectMatchesOracle({ ...view, mines }) === 0) impossible++;
      }
    }
    expect(impossible).toBeGreaterThan(100);
  });

  it('treats a flagged tile as a closed one', () => {
    const view = parseView(['1...'], 2);
    const flagged = parseView(['1.F.'], 2);
    expect(listLayouts(flagged, ALL)).toEqual(listLayouts(view, ALL));
  });

  it('gives up above the number of layouts asked for, not at it', () => {
    // Two mines on four tiles: six layouts.
    const view = parseView(['....'], 2);
    expect(listLayouts(view, { maxLayouts: 6 })).toHaveLength(6);
    expect(listLayouts(view, { maxLayouts: 5 })).toBeNull();
  });

  it('gives up when the search takes too many steps', () => {
    const view = parseView(['....'], 2);
    expect(listLayouts(view, { maxLayouts: 6, maxSteps: 5 })).toBeNull();
    expect(listLayouts(view, { maxLayouts: 6, maxSteps: 100 })).toHaveLength(6);
  });
});

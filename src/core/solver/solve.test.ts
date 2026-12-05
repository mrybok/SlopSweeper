import { describe, expect, it } from 'vitest';
import { tileCount } from '../board';
import { reveal, toggleFlag, toView } from '../game';
import { gameFromLayout } from '../testing/layout';
import { CLOSED, FLAGGED } from '../types';
import type { BoardConfig, BoardView } from '../types';
import { solve, solveCounted } from './index';
import { formatView, parseView } from './testing/ascii';
import { bruteForce, ORACLE_MAX_CLOSED } from './testing/oracle';
import { randomPosition } from './testing/randomView';

/**
 * Compares a solve with the brute-force oracle, tile by tile. Returns whether
 * the view was consistent, so callers can count what they exercised.
 */
function expectMatchesOracle(view: BoardView): boolean {
  const where = `\n${formatView(view).join('\n')} (${view.mines} mines)\n`;
  const oracle = bruteForce(view);
  const { result, layouts } = solveCounted(view);

  expect(layouts, `layouts${where}`).toBe(oracle.total);
  if (oracle.total === 0n) {
    expect(result.status, where).toBe('inconsistent');
    return false;
  }
  expect(result.status, where).toBe('ok');

  const safe: number[] = [];
  const mines: number[] = [];
  let unconstrained = 0;
  for (let tile = 0; tile < tileCount(view); tile++) {
    const cell = view.cells[tile];
    const actual = result.probabilities[tile]!;
    if (cell !== CLOSED && cell !== FLAGGED) {
      expect(actual, `open tile ${tile}${where}`).toBeNaN();
      continue;
    }
    const count = oracle.mineCounts[tile]!;
    const expected = Number(count) / Number(oracle.total);
    expect(
      Math.abs(actual - expected),
      `tile ${tile}: ${actual} vs ${expected}${where}`,
    ).toBeLessThan(1e-12);
    if (count === 0n) safe.push(tile);
    if (count === oracle.total) mines.push(tile);
    if (result.frontier[tile] === 0) {
      unconstrained++;
      expect(result.residual, `residual at ${tile}${where}`).toBe(actual);
    }
  }
  if (unconstrained === 0) expect(result.residual, where).toBeNull();
  expect(result.safe, `safe${where}`).toEqual(safe);
  expect(result.mines, `mines${where}`).toEqual(mines);
  return true;
}

/**
 * Checks everything a solve under `nodeBudget` reports against the oracle,
 * for a view the oracle finds consistent. A tile may be left unknown only in
 * a partial result; whatever is reported must be right. Returns what the
 * result held, so callers can count what they exercised.
 */
function expectReportedMatchesOracle(
  view: BoardView,
  nodeBudget: number,
): { partial: boolean; figures: number; certain: number } {
  const where = `\n${formatView(view).join('\n')} (${view.mines} mines, budget ${nodeBudget})\n`;
  const oracle = bruteForce(view);
  const result = solve(view, { nodeBudget });
  const partial = result.status === 'partial';
  if (!partial) expect(result.status, where).toBe('ok');

  const safe: number[] = [];
  const mines: number[] = [];
  let figures = 0;
  for (let tile = 0; tile < tileCount(view); tile++) {
    const cell = view.cells[tile];
    const actual = result.probabilities[tile]!;
    if (cell !== CLOSED && cell !== FLAGGED) {
      expect(actual, `open tile ${tile}${where}`).toBeNaN();
      continue;
    }
    if (partial && result.frontier[tile] === 0) {
      expect(actual, `tile ${tile} away from the numbers${where}`).toBeNaN();
    }
    if (Number.isNaN(actual)) {
      expect(partial, `tile ${tile} unknown${where}`).toBe(true);
      continue;
    }
    const count = oracle.mineCounts[tile]!;
    const expected = Number(count) / Number(oracle.total);
    expect(
      Math.abs(actual - expected),
      `tile ${tile}: ${actual} vs ${expected}${where}`,
    ).toBeLessThan(1e-12);
    // Certainty is claimed exactly when the value is 0 or 1, and only then.
    expect(actual === 0, `tile ${tile} safe${where}`).toBe(count === 0n);
    expect(actual === 1, `tile ${tile} mine${where}`).toBe(
      count === oracle.total,
    );
    if (actual === 0) safe.push(tile);
    else if (actual === 1) mines.push(tile);
    else figures++;
  }
  expect(result.safe, `safe${where}`).toEqual(safe);
  expect(result.mines, `mines${where}`).toEqual(mines);
  if (partial) expect(result.residual, where).toBeNull();
  return { partial, figures, certain: safe.length + mines.length };
}

function closedCount(view: BoardView): number {
  return view.cells.filter((cell) => cell === CLOSED || cell === FLAGGED)
    .length;
}

/** Tile index on a 9×9 board from legacy's 1-based `row,col` ids. */
function at(row: number, col: number): number {
  return (row - 1) * 9 + (col - 1);
}

describe('solve against the oracle', () => {
  it('agrees on a few thousand random small positions', () => {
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
    let uncertain = 0;
    for (const [rows, cols] of sizes) {
      const tiles = rows * cols;
      const maxMines = Math.floor(tiles * 0.5);
      for (let mines = 0; mines <= maxMines; mines++) {
        const config: BoardConfig = { rows, cols, mines };
        for (let seed = 0; seed < 60; seed++) {
          // Zero moves is a fully closed board; many moves usually ends won.
          const view = randomPosition(config, seed * 104729 + tiles, seed % 9);
          expect(expectMatchesOracle(view)).toBe(true);
          views++;
          const result = solve(view);
          if (result.probabilities.some((p) => p > 0 && p < 1)) uncertain++;
        }
      }
    }
    expect(views).toBeGreaterThan(3000);
    expect(uncertain).toBeGreaterThan(1000);
  });

  it('reports nothing wrong when the budget runs out part way', () => {
    // Boards wide enough for several separate groups of tiles, and budgets
    // that pay for some of the groups but not all.
    const sizes: [number, number][] = [
      [1, 14],
      [2, 10],
      [3, 7],
      [3, 8],
      [3, 10],
      [4, 5],
    ];
    let partial = 0;
    let withFigures = 0;
    let beyondPropagation = 0;
    for (const [rows, cols] of sizes) {
      const tiles = rows * cols;
      for (let mines = 2; mines <= Math.floor(tiles * 0.4); mines++) {
        const config: BoardConfig = { rows, cols, mines };
        for (let seed = 0; seed < 40; seed++) {
          const view = randomPosition(
            config,
            seed * 7919 + tiles,
            1 + (seed % 9),
          );
          if (closedCount(view) > ORACLE_MAX_CLOSED) continue;
          const propagated = expectReportedMatchesOracle(view, 0);
          for (const nodeBudget of [1, 2, 3, 5, 8, 13, 21]) {
            const reported = expectReportedMatchesOracle(view, nodeBudget);
            if (!reported.partial) break;
            partial++;
            if (reported.figures > 0) withFigures++;
            if (reported.certain > propagated.certain) beyondPropagation++;
          }
        }
      }
    }
    // Guard against the test passing because nothing was exercised.
    expect(partial).toBeGreaterThan(1500);
    expect(withFigures).toBeGreaterThan(500);
    expect(beyondPropagation).toBeGreaterThan(10);
  });

  it('agrees when the stated mine count is wrong for the numbers shown', () => {
    // Real positions, then a mine total the position was not made with:
    // sometimes still possible, sometimes not.
    let consistent = 0;
    let impossible = 0;
    for (let seed = 0; seed < 300; seed++) {
      const config: BoardConfig = { rows: 4, cols: 4, mines: 2 + (seed % 5) };
      const view = randomPosition(config, seed, 1 + (seed % 4));
      for (const delta of [-2, -1, 1, 2]) {
        const mines = view.mines + delta;
        if (mines < 0) continue;
        if (expectMatchesOracle({ ...view, mines })) consistent++;
        else impossible++;
      }
    }
    expect(consistent).toBeGreaterThan(100);
    expect(impossible).toBeGreaterThan(100);
  });

  it('agrees on the fixture from the legacy test() function', () => {
    // legacy/app.js test(): 9×9, 12 mines, everything open except 8 flagged
    // mines and 8 closed tiles (4 of them mines).
    let game = gameFromLayout([
      '........*',
      '.......*.',
      '........*',
      '.......**',
      '.......**',
      '.........',
      '..*......',
      '.*.*.....',
      '*..*.....',
    ]);
    const keptClosed = new Set([at(2, 9), at(8, 1), at(9, 2), at(9, 3)]);
    for (let tile = 0; tile < 81; tile++) {
      if (game.mineMask[tile] === 0 && !keptClosed.has(tile)) {
        game = reveal(game, tile);
      }
    }
    const flags = [
      at(2, 8),
      at(4, 8),
      at(5, 8),
      at(5, 9),
      at(7, 3),
      at(8, 4),
      at(9, 1),
      at(9, 4),
    ];
    for (const tile of flags) game = toggleFlag(game, tile);
    expect(game.status).toBe('playing');
    expect(game.openCount).toBe(65);
    expect(game.flagCount).toBe(8);

    const view = toView(game);
    expect(expectMatchesOracle(view)).toBe(true);

    // The solver does not trust flags. Seven of the eight follow from the
    // numbers; the one at 9,1 does not (legacy took it as given), and nothing
    // here is provably safe.
    const result = solve(view);
    expect(result.mines).toEqual(flags.filter((tile) => tile !== at(9, 1)));
    expect(result.safe).toEqual([]);
    expect(result.probabilities[at(9, 1)]).toBeCloseTo(5 / 7, 14);
    expect(result.probabilities[at(8, 2)]).toBeCloseTo(1 / 7, 14);
  });
});

describe('solve', () => {
  it('splits one mine evenly between two symmetric tiles', () => {
    const result = solve(parseView(['.1.'], 1));
    expect(result.status).toBe('ok');
    expect([...result.probabilities]).toEqual([0.5, Number.NaN, 0.5]);
    expect([...result.frontier]).toEqual([1, 0, 1]);
    expect(result.residual).toBeNull();
    expect(result.safe).toEqual([]);
    expect(result.mines).toEqual([]);
  });

  describe('lets the total mine count change the answer', () => {
    // Tiles 0, 2, 4 touch the numbers: either tile 2 alone is a mine, or
    // tiles 0 and 4 both are. Tiles 5 and 6 touch nothing.
    const rows = ['.1.1...'];

    it('one mine: it must be the shared tile', () => {
      const result = solve(parseView(rows, 1));
      expect(result.mines).toEqual([2]);
      expect(result.safe).toEqual([0, 4, 5, 6]);
      expect(result.residual).toBe(0);
    });

    it('two mines: three layouts, weighted by the leftover tiles', () => {
      // {2} plus one of two leftover tiles (2 ways), or {0, 4} (1 way).
      const result = solve(parseView(rows, 2));
      const p = result.probabilities;
      expect(p[2]).toBeCloseTo(2 / 3, 14);
      expect(p[0]).toBeCloseTo(1 / 3, 14);
      expect(p[4]).toBeCloseTo(1 / 3, 14);
      expect(p[5]).toBeCloseTo(1 / 3, 14);
      expect(result.residual).toBe(p[6]);
      expect(result.safe).toEqual([]);
      expect(result.mines).toEqual([]);
    });

    it('three mines: the balance tips the other way', () => {
      // {2} plus both leftover tiles (1 way), or {0, 4} plus one (2 ways).
      const result = solve(parseView(rows, 3));
      const p = result.probabilities;
      expect(p[2]).toBeCloseTo(1 / 3, 14);
      expect(p[0]).toBeCloseTo(2 / 3, 14);
      expect(result.residual).toBeCloseTo(2 / 3, 14);
    });

    it('four mines: every closed tile but one must be a mine', () => {
      const result = solve(parseView(rows, 4));
      expect(result.mines).toEqual([0, 4, 5, 6]);
      expect(result.safe).toEqual([2]);
      expect(result.residual).toBe(1);
    });

    it('five mines: impossible', () => {
      expect(solve(parseView(rows, 5)).status).toBe('inconsistent');
    });
  });

  it('couples separate groups only through the leftover mines', () => {
    // One mine in {0, 2}, one in {6, 8}; tiles 3, 4, 5 share what is left.
    const rows = ['.1.....1.'];
    const three = solve(parseView(rows, 3));
    expect(three.probabilities[0]).toBe(0.5);
    expect(three.probabilities[8]).toBe(0.5);
    expect(three.residual).toBeCloseTo(1 / 3, 14);
    expect(solve(parseView(rows, 2)).safe).toEqual([3, 4, 5]);
    expect(solve(parseView(rows, 5)).mines).toEqual([3, 4, 5]);
  });

  it('treats a large group of interchangeable tiles as one choice', () => {
    const view = parseView(['.....', '.....', '..1..', '.....', '.....'], 5);
    // One unit of work: "one mine among these eight".
    const result = solve(view, { nodeBudget: 1 });
    expect(result.status).toBe('ok');
    for (const tile of [6, 7, 8, 11, 13, 16, 17, 18]) {
      expect(result.probabilities[tile]).toBe(1 / 8);
    }
    // Four mines on the sixteen tiles away from the number.
    expect(result.residual).toBe(0.25);
    expect(result.probabilities[0]).toBe(0.25);
    expect(result.probabilities[12]).toBeNaN();
  });

  it('counts no layouts when the budget runs out', () => {
    const view = parseView(['....', '11..'], 2);
    expect(solveCounted(view).layouts).toBe(bruteForce(view).total);
    const cut = solveCounted(view, { nodeBudget: 0 });
    expect(cut.result.status).toBe('partial');
    expect(cut.layouts).toBeNull();
  });

  it('reports only what propagation proved when the budget runs out', () => {
    const view = parseView(['....', '11..'], 2);
    const full = solve(view);
    expect(full.status).toBe('ok');
    expect(full.safe).toEqual([2, 6]);
    expect(full.probabilities[0]).toBe(0.5);
    expect(full.residual).toBe(0.5);

    const cut = solve(view, { nodeBudget: 0 });
    expect(cut.status).toBe('partial');
    expect(cut.safe).toEqual([2, 6]);
    expect(cut.mines).toEqual([]);
    expect(cut.residual).toBeNull();
    expect([...cut.probabilities]).toEqual([
      Number.NaN,
      Number.NaN,
      0,
      Number.NaN,
      Number.NaN,
      Number.NaN,
      0,
      Number.NaN,
    ]);
    expect([...cut.frontier]).toEqual([...full.frontier]);
  });

  it('keeps the groups it could count when the budget runs out on another', () => {
    // Left: one mine among tiles 0 and 2. Right: either tile 7, or tiles 5
    // and 9. Tiles 3 and 4 touch no number.
    const view = parseView(['.1....1.1.'], 3);
    const full = solve(view);
    expect(full.status).toBe('ok');
    expect(full.probabilities[0]).toBe(0.5);
    expect(full.probabilities[7]).toBeCloseTo(2 / 3, 14);
    expect(full.residual).toBeCloseTo(1 / 3, 14);

    // One unit pays for the left group only. Its mine count is fixed, so its
    // figures do not depend on the rest; the right group's would.
    const cut = solve(view, { nodeBudget: 1 });
    expect(cut.status).toBe('partial');
    expect(cut.residual).toBeNull();
    expect(cut.safe).toEqual([]);
    expect(cut.mines).toEqual([]);
    const unknown = Number.NaN;
    expect([...cut.probabilities]).toEqual([
      0.5,
      unknown,
      0.5,
      unknown,
      unknown,
      unknown,
      unknown,
      unknown,
      unknown,
      unknown,
    ]);
    expect([...cut.frontier]).toEqual([...full.frontier]);

    // The same with the small group last: it is still the one counted.
    const mirrored = solve(parseView(['.1.1...1.'], 3), { nodeBudget: 1 });
    expect(mirrored.status).toBe('partial');
    expect([...mirrored.probabilities]).toEqual([
      unknown,
      unknown,
      unknown,
      unknown,
      unknown,
      unknown,
      0.5,
      unknown,
      0.5,
    ]);
  });

  it('keeps what is certain in a counted group whose mine count varies', () => {
    // Left group: one mine among tiles 0, 8 and 9; one among 9 and 11; two
    // among 8, 9 and 16. Either 9 and 16 are mines, or 8, 11 and 16 are: two
    // mines or three, so the figures for 8, 9 and 11 depend on the rest of
    // the board. Tile 0 is safe and tile 16 a mine either way, which
    // propagation does not see.
    const view = parseView(['.11....1', '..1.....', '.21...2.'], 7);
    const propagated = solve(view, { nodeBudget: 0 });
    expect(propagated.status).toBe('partial');
    expect(propagated.safe).toEqual([3, 19]);
    expect(propagated.mines).toEqual([]);

    // Enough for the left group, not for the right one as well.
    const cut = solve(view, { nodeBudget: 11 });
    expect(cut.status).toBe('partial');
    expect(cut.safe).toEqual([0, 3, 19]);
    expect(cut.mines).toEqual([16]);
    for (const tile of [8, 9, 11]) expect(cut.probabilities[tile]).toBeNaN();
    expectReportedMatchesOracle(view, 11);

    const full = solve(view);
    expect(full.status).toBe('ok');
    expect(full.probabilities[9]).toBeGreaterThan(0);
    expect(full.probabilities[9]).toBeLessThan(1);
  });

  it('gives mines / tiles everywhere on a closed board', () => {
    const result = solve(parseView(['....', '....', '....'], 5));
    expect(result.status).toBe('ok');
    expect(result.residual).toBe(5 / 12);
    expect([...result.probabilities]).toEqual(
      Array.from({ length: 12 }, () => 5 / 12),
    );
    expect(result.frontier.every((flag) => flag === 0)).toBe(true);
    expect(result.safe).toEqual([]);
    expect(result.mines).toEqual([]);
  });

  it('stays exact on a closed expert board', () => {
    const cells = new Int8Array(480).fill(CLOSED);
    const result = solve({ rows: 16, cols: 30, mines: 99, cells });
    expect(result.residual).toBe(99 / 480);
  });

  it('knows every tile when there are no mines, or nothing but mines', () => {
    const none = solve(parseView(['..', '..'], 0));
    expect(none.safe).toEqual([0, 1, 2, 3]);
    expect(none.residual).toBe(0);
    const all = solve(parseView(['..', '..'], 4));
    expect(all.mines).toEqual([0, 1, 2, 3]);
    expect(all.residual).toBe(1);
  });

  it('ignores flags', () => {
    const flagged = solve(parseView(['F1.', '..F'], 1));
    const plain = solve(parseView(['.1.', '...'], 1));
    expect(flagged).toEqual(plain);
    expect(flagged.probabilities[0]).toBe(0.2);
  });

  it('solves a finished board', () => {
    const won = solve(parseView(['1.', '11'], 1));
    expect(won.status).toBe('ok');
    expect(won.mines).toEqual([1]);

    const open = solve(parseView(['00', '00'], 0));
    expect(open.status).toBe('ok');
    expect(open.residual).toBeNull();
    expect(open.probabilities.every((p) => Number.isNaN(p))).toBe(true);
  });

  it('reports views that no layout can produce', () => {
    const impossible = [
      parseView(['.3.'], 2), // the numbers contradict each other
      parseView(['.1.'], 2), // more mines than the numbers allow
      parseView(['2.', '..'], 1), // fewer mines than the numbers need
      parseView(['.10', '.10', '.10'], 0), // a proven mine, but none exist
      parseView(['..'], 3), // more mines than tiles
      parseView(['00'], 1), // a mine with nowhere to go
      parseView(['.01'], 1), // a number with no closed tile for its mine
    ];
    for (const view of impossible) {
      const result = solve(view);
      const where = formatView(view).join('/');
      expect(result.status, where).toBe('inconsistent');
      expect(result.safe, where).toEqual([]);
      expect(result.mines, where).toEqual([]);
      expect(result.residual, where).toBeNull();
      expect(
        result.probabilities.every((p) => Number.isNaN(p)),
        where,
      ).toBe(true);
    }
  });
});

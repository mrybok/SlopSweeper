import { describe, expect, it } from 'vitest';
import { tileCount } from '../board';
import { createGameWithMines, reveal, toView } from '../game';
import { solve } from '../solver';
import { formatView, parseView } from '../solver/testing/ascii';
import { randomPosition } from '../solver/testing/randomView';
import { CLOSED, FLAGGED } from '../types';
import type { BoardView, GameState } from '../types';
import { endgameChoice } from './endgame';
import { POLICIES } from './index';
import { safestTiles } from './safest';

const ALL = { maxLayouts: 1_000_000 };

function closedTiles(view: BoardView): number[] {
  const tiles: number[] = [];
  for (let tile = 0; tile < tileCount(view); tile++) {
    const cell = view.cells[tile];
    if (cell === CLOSED || cell === FLAGGED) tiles.push(tile);
  }
  return tiles;
}

function sameCells(a: BoardView, b: BoardView): boolean {
  return a.cells.every((cell, tile) => cell === b.cells[tile]);
}

/**
 * One game per mine layout that fits the view, played by the engine up to the
 * view. Found by trying every way to put the mines on the closed tiles and
 * keeping the games that then look like the view. Shares nothing with the
 * solver or with `listLayouts`.
 */
function gamesShowing(view: BoardView): GameState[] {
  const closed = closedTiles(view);
  const open: number[] = [];
  const bare = { ...view, cells: view.cells.slice() };
  for (let tile = 0; tile < tileCount(view); tile++) {
    if (view.cells[tile]! >= 0) open.push(tile);
    if (view.cells[tile] === FLAGGED) bare.cells[tile] = CLOSED;
  }
  const config = { rows: view.rows, cols: view.cols, mines: view.mines };
  const games: GameState[] = [];
  for (let placement = 0; placement < 2 ** closed.length; placement++) {
    const mines = closed.filter((_, bit) => (placement & (1 << bit)) !== 0);
    if (mines.length !== view.mines) continue;
    let game = createGameWithMines(config, mines);
    for (const tile of open) game = reveal(game, tile);
    if (sameCells(toView(game), bare)) games.push(game);
  }
  return games;
}

/** The games still going after `tile` is opened in each, by what they show. */
function afterOpening(
  games: readonly GameState[],
  tile: number,
): GameState[][] {
  const groups = new Map<string, GameState[]>();
  for (const game of games) {
    const next = reveal(game, tile);
    if (next.status === 'lost') continue;
    const key = toView(next).cells.join(',');
    const group = groups.get(key);
    if (group === undefined) groups.set(key, [next]);
    else group.push(next);
  }
  return [...groups.values()];
}

/**
 * How many of `games` (which all show the same view) the best play wins, by
 * trying every closed tile at every step, with the engine opening it in every
 * game. No shortcuts: safe tiles get no special treatment.
 */
function bestByEngine(
  games: readonly GameState[],
  seen: Map<string, number>,
): number {
  const game = games[0]!;
  if (game.status === 'won') return games.length;
  const view = toView(game);
  const key = view.cells.join(',');
  const known = seen.get(key);
  if (known !== undefined) return known;
  let best = 0;
  for (const tile of closedTiles(view)) {
    best = Math.max(best, winsByEngine(games, tile, seen));
  }
  seen.set(key, best);
  return best;
}

function winsByEngine(
  games: readonly GameState[],
  tile: number,
  seen: Map<string, number>,
): number {
  let wins = 0;
  for (const group of afterOpening(games, tile)) {
    wins += bestByEngine(group, seen);
  }
  return wins;
}

function guess(name: string, view: BoardView, random: number): number {
  return POLICIES.get(name)!.guess({
    view,
    solver: solve(view),
    random: () => random,
  });
}

/** Small positions in which a tile has to be risked. */
function* guessPositions(): Generator<BoardView> {
  const sizes: [number, number][] = [
    [1, 7],
    [2, 4],
    [2, 5],
    [3, 3],
    [3, 4],
    [4, 4],
  ];
  for (const [rows, cols] of sizes) {
    for (let mines = 1; mines <= (rows * cols) / 2; mines++) {
      for (let seed = 0; seed < 40; seed++) {
        const view = randomPosition(
          { rows, cols, mines },
          seed * 7919 + cols,
          1 + (seed % 6),
        );
        const closed = closedTiles(view).length;
        if (closed === view.mines || closed > 11) continue;
        const solver = solve(view);
        if (solver.status !== 'ok' || solver.safe.length > 0) continue;
        yield view;
      }
    }
  }
}

describe('endgameChoice', () => {
  it('wins one layout of two when nothing tells them apart', () => {
    // The mine is on tile 0 or tile 1, and both numbers see both.
    const view = parseView(['..', '11'], 1);
    const choice = endgameChoice(view);
    expect(choice).toEqual({ tiles: [0], wins: 1, layouts: 2 });
  });

  it('wins every layout when a safe tile tells them apart', () => {
    // Tile 2 is safe. It shows 1 with the mine on tile 1, and 0 with it on 0.
    const view = parseView(['...', '11.'], 1);
    expect(endgameChoice(view)).toEqual({ tiles: [2], wins: 2, layouts: 2 });
  });

  it('takes a likelier mine when opening it tells more', () => {
    // Two mines on the five tiles around the 2 (0, 1, 2, 4 and 6), one on
    // tile 3 or tile 7. A tile around the 2 is a mine in 8 layouts of 20,
    // tiles 3 and 7 in 10.
    const view = parseView(['....', '.2..'], 3);
    expect(safestTiles(view, solve(view))).toEqual([0, 1, 2, 4, 6]);
    const games = gamesShowing(view);
    const seen = new Map<string, number>();
    expect(games).toHaveLength(20);
    const wins = closedTiles(view).map((tile) =>
      winsByEngine(games, tile, seen),
    );
    // For tiles 0, 1, 2, 3, 4, 6 and 7. Tiles 3 and 7 see tiles 2 and 6, and
    // what they show sorts out more.
    expect(wins).toEqual([4, 3, 4, 5, 4, 4, 5]);
    expect(endgameChoice(view)).toEqual({ tiles: [3], wins: 5, layouts: 20 });
  });

  it('keeps the preferred tiles unless another wins more', () => {
    const coinFlip = parseView(['..', '11'], 1);
    expect(endgameChoice(coinFlip, { prefer: [1] })!.tiles).toEqual([1]);
    expect(endgameChoice(coinFlip, { prefer: [1, 0] })!.tiles).toEqual([0, 1]);

    const view = parseView(['....', '.2..'], 3);
    // Tile 7 wins as many layouts as tile 3, tile 0 fewer.
    expect(endgameChoice(view, { prefer: [7] })!.tiles).toEqual([7]);
    expect(endgameChoice(view, { prefer: [0] })).toEqual({
      tiles: [3],
      wins: 5,
      layouts: 20,
    });
    // Of several, the ones that win the most are kept.
    expect(endgameChoice(view, { prefer: [0, 7, 1, 3] })!.tiles).toEqual([
      3, 7,
    ]);
    // Tiles 0 and 2 win as many as each other, but tile 3 wins more.
    expect(endgameChoice(view, { prefer: [0, 2] })!.tiles).toEqual([3]);
    // An open tile is no choice, and preferring none is preferring nothing.
    expect(endgameChoice(view, { prefer: [5] })!.tiles).toEqual([3]);
    expect(endgameChoice(view, { prefer: [] })!.tiles).toEqual([3]);
  });

  it('never returns a flagged tile, and plays on as if there were no flags', () => {
    const view = parseView(['...F', '.2..'], 3);
    expect(endgameChoice(view)).toEqual({ tiles: [7], wins: 5, layouts: 20 });
    expect(endgameChoice(view, { prefer: [3, 7] })!.tiles).toEqual([7]);
    // With tile 2 flagged the count is the same: tile 3 still sees it.
    const other = parseView(['..F.', '.2..'], 3);
    expect(endgameChoice(other)).toEqual({ tiles: [3], wins: 5, layouts: 20 });
    expect(endgameChoice(parseView(['FF', '11'], 1))).toBeNull();
  });

  it('has no answer above the number of layouts it was given', () => {
    // Two mines on four tiles: six layouts.
    const view = parseView(['....'], 2);
    expect(endgameChoice(view, { maxLayouts: 5 })).toBeNull();
    expect(endgameChoice(view, { maxLayouts: 6 })!.layouts).toBe(6);
  });

  it('has no answer when the search runs out of budget', () => {
    const view = parseView(['....', '.2..'], 3);
    expect(endgameChoice(view, { nodeBudget: 10 })).toBeNull();
    expect(endgameChoice(view, { nodeBudget: 100_000 })).not.toBeNull();
  });

  it('has no answer for a view that no layout can produce', () => {
    expect(endgameChoice(parseView(['.3.'], 2))).toBeNull();
  });

  it('has no answer when nothing is left to find out', () => {
    // The mine is on tile 1, and there is no other closed tile.
    expect(endgameChoice(parseView(['1.1'], 1))).toBeNull();
  });

  it('agrees with the engine playing every tile in every layout', () => {
    let checked = 0;
    let lessThanSafest = 0;
    for (const view of guessPositions()) {
      const games = gamesShowing(view);
      const seen = new Map<string, number>();
      const best = bestByEngine(games, seen);
      const choice = endgameChoice(view, ALL);
      const at = formatView(view).join('/');
      expect(choice, at).not.toBeNull();
      expect(choice!.layouts, at).toBe(games.length);
      expect(choice!.wins, at).toBe(best);
      expect(choice!.tiles, at).toHaveLength(1);
      expect(winsByEngine(games, choice!.tiles[0]!, seen), at).toBe(best);
      checked++;

      // Whatever tile is preferred, it is returned if and only if it is one
      // of the best.
      const closed = closedTiles(view);
      const winning = closed.filter(
        (tile) => winsByEngine(games, tile, seen) === best,
      );
      for (const prefer of closed) {
        const preferred = endgameChoice(view, { ...ALL, prefer: [prefer] });
        expect(preferred!.wins, at).toBe(best);
        expect(
          preferred!.tiles[0] === prefer,
          `${at} preferring ${prefer}`,
        ).toBe(winning.includes(prefer));
      }
      // With every tile preferred, the answer is every best tile.
      const every = endgameChoice(view, { ...ALL, prefer: closed });
      expect(every!.tiles, at).toEqual(winning);
      // With only the others preferred, it is one of the best all the same.
      const others = closed.filter((tile) => !winning.includes(tile));
      const despite = endgameChoice(view, { ...ALL, prefer: others });
      expect(despite!.tiles, at).toHaveLength(1);
      expect(winning, at).toContain(despite!.tiles[0]);

      const safest = safestTiles(view, solve(view));
      const bestOfSafest = Math.max(
        ...safest.map((tile) => winsByEngine(games, tile, seen)),
      );
      if (bestOfSafest < best) lessThanSafest++;
    }
    expect(checked).toBeGreaterThan(200);
    // The reason for the search: the least likely mine is not always the
    // tile to open.
    expect(lessThanSafest).toBeGreaterThan(0);
  });
});

describe('endgame-corner', () => {
  it('opens a corner first', () => {
    const untouched = parseView(['.....', '.....', '.....'], 3);
    expect(guess('endgame-corner', untouched, 0.99)).toBe(0);
  });

  it('takes the tile that wins the most layouts', () => {
    const view = parseView(['....', '.2..'], 3);
    for (const random of [0, 0.5, 0.99]) {
      // Tiles 3 and 7 are the likelier mines, which progress-corner leaves.
      expect(guess('progress-corner', view, random)).not.toBe(3);
      expect(guess('endgame-corner', view, random)).toBe(3);
    }
  });

  it('takes the tile progress-corner takes when none wins more', () => {
    const coinFlip = parseView(['..', '11'], 1);
    expect(guess('endgame-corner', coinFlip, 0)).toBe(0);
    expect(guess('endgame-corner', coinFlip, 0.99)).toBe(1);
    // Tiles 2 and 6 win the most, and they are the ones progress-corner
    // chooses between.
    const twoRows = parseView(['1...', '....'], 2);
    expect(guess('endgame-corner', twoRows, 0)).toBe(2);
    expect(guess('endgame-corner', twoRows, 0.99)).toBe(6);
  });

  it('plays as progress-corner while too many layouts are left', () => {
    const view = parseView(
      ['1.....', '......', '......', '......', '......', '......'],
      8,
    );
    expect(endgameChoice(view)).toBeNull();
    for (const random of [0, 0.3, 0.6, 0.99]) {
      expect(guess('endgame-corner', view, random)).toBe(
        guess('progress-corner', view, random),
      );
    }
  });
});

// The positions the figures of the text on the solver show, and what the
// solver and the guessing rules say of them. Nothing here is worked out by
// hand: a figure prints what these functions count, so a change to a rule
// changes the figure with it, and `positions.test.ts` holds the numbers the
// text itself states.

import { colOf, rowOf } from '../../core/board';
import { endgameChoice } from '../../core/policy/endgame';
import { chanceHintTiles, hintTiles } from '../../core/policy/hint';
import { withOpened } from '../../core/policy/lookahead';
import { progressChances } from '../../core/policy/progress';
import { HINT_SAFETY, riskFigure } from '../../core/policy/risk';
import { safestTiles } from '../../core/policy/safest';
import { listLayouts, solveCounted } from '../../core/solver';
import type { SolverResult } from '../../core/solver';
import { CLOSED, MINE } from '../../core/types';
import type { BoardView, GridSize, TileIndex } from '../../core/types';

/**
 * A view from a drawing of it, a string per row: `#` is a closed tile, `.`
 * an open one with no mine around it, and a digit an open one that shows it.
 */
export function viewOf(drawing: readonly string[], mines: number): BoardView {
  const cols = drawing[0]!.length;
  const cells = new Int8Array(drawing.length * cols);
  drawing.forEach((row, at) => {
    for (let col = 0; col < cols; col++) {
      const cell = row[col];
      cells[at * cols + col] =
        cell === '#' ? CLOSED : cell === '.' ? 0 : Number(cell);
    }
  });
  return { rows: drawing.length, cols, mines, cells };
}

/** A position that needs a guess, with what the solver knows of it. */
export interface Position {
  readonly view: BoardView;
  readonly solver: SolverResult;
  /** How many layouts of the mines fit the view. */
  readonly layouts: bigint;
  /** The tiles the text names, by the letters it gives them. */
  readonly named: Readonly<Record<string, TileIndex>>;
}

function position(
  drawing: readonly string[],
  mines: number,
  named: Readonly<Record<string, TileIndex>>,
): Position {
  const view = viewOf(drawing, mines);
  const { result, layouts } = solveCounted(view);
  if (layouts === null) throw new Error('the position was not counted');
  return { view, solver: result, layouts, named };
}

/**
 * An easy game four moves in (seed 163, as the hint plays it): A and B are
 * equally likely mines, and A is far more likely to prove another tile safe.
 */
export const LOOKAHEAD: Position = position(
  [
    '..1######',
    '111######',
    '#212#####',
    '#########',
    '#########',
    '#########',
    '#########',
    '#########',
    '#########',
  ],
  10,
  { A: 28, B: 30 },
);

/**
 * An easy game three moves in (seed 24): A is the least likely mine, and B,
 * a little likelier, makes progress whenever it is safe.
 */
export const TRADE: Position = position(
  [
    '2#####1..',
    '######211',
    '######2##',
    '#########',
    '#########',
    '#########',
    '#########',
    '#########',
    '#########',
  ],
  10,
  { A: 33, B: 23 },
);

/** Where a tile is, in words, as a tile of the game says it. */
export function whereIs(size: GridSize, tile: TileIndex): string {
  return `row ${rowOf(size, tile) + 1}, column ${colOf(size, tile) + 1}`;
}

/** The letter the text gives the tile, if it gives it one. */
export function letterOf(of: Position, tile: TileIndex): string | null {
  for (const [letter, named] of Object.entries(of.named)) {
    if (named === tile) return letter;
  }
  return null;
}

/** A share as a percentage with one decimal, without the sign: `70.0`. */
export function percent(share: number): string {
  return (share * 100).toFixed(1);
}

// --- what opening a tile leads to -------------------------------------------

/**
 * What an opened tile turns out to be: `progress` when it is safe and
 * another tile is then proven safe, `nothing` when it is safe and the next
 * move is still a guess, `mine` when the game is lost.
 */
export type OutcomeKind = 'progress' | 'nothing' | 'mine';

export interface Outcome {
  /** The number the tile shows, or `null` where it is a mine. */
  readonly shown: number | null;
  /** The share of the layouts in which it comes to this. */
  readonly share: number;
  readonly kind: OutcomeKind;
  /** The board as it then is. */
  readonly view: BoardView;
  /** What the solver says of that board; `null` where the game is lost. */
  readonly solver: SolverResult | null;
}

export interface Opening {
  readonly tile: TileIndex;
  /** The share of the layouts in which the tile is safe. */
  readonly safe: number;
  /** The share in which it is safe and another tile is then proven safe. */
  readonly progress: number;
  /** By the number shown, lowest first, and the mine last. */
  readonly outcomes: readonly Outcome[];
}

const share = (part: bigint, whole: bigint): number =>
  Number(part) / Number(whole);

/**
 * What opening `tile` leads to, over all the layouts that fit the position:
 * each number it could show is put in its place and the board solved again,
 * as the rule of one move ahead does.
 */
export function openingOf(of: Position, tile: TileIndex): Opening {
  const outcomes: Outcome[] = [];
  let safe = 0n;
  let progress = 0n;
  for (let shown = 0; shown <= 8; shown++) {
    const view = withOpened(of.view, tile, shown);
    const { result, layouts } = solveCounted(view);
    if (layouts === null) throw new Error('the position was not counted');
    if (layouts === 0n) continue;
    safe += layouts;
    const proves = result.safe.length > 0;
    if (proves) progress += layouts;
    outcomes.push({
      shown,
      share: share(layouts, of.layouts),
      kind: proves ? 'progress' : 'nothing',
      view,
      solver: result,
    });
  }
  if (safe < of.layouts) {
    outcomes.push({
      shown: null,
      share: share(of.layouts - safe, of.layouts),
      kind: 'mine',
      view: withOpened(of.view, tile, MINE),
      solver: null,
    });
  }
  return {
    tile,
    safe: share(safe, of.layouts),
    progress: share(progress, of.layouts),
    outcomes,
  };
}

/**
 * What a tile is worth when being safe counts `safety` percent and proving
 * another tile safe the rest: the score of the trade, as a share.
 */
export function scoreOf(opening: Opening, safety = HINT_SAFETY): number {
  return 1 - riskFigure(1 - opening.safe, opening.progress, safety);
}

/** The least likely mines of a position. */
export function leastLikely(of: Position): TileIndex[] {
  return safestTiles(of.view, of.solver);
}

// --- the board at the two levels of solver help with figures ----------------

export interface Figures {
  /** Per tile, what it shows and is shaded by. */
  readonly risks: readonly number[];
  /** The tiles a hint may light. */
  readonly hints: readonly TileIndex[];
}

/** The board with solver help on Chances: the chance of a mine. */
export function chancesOf(of: Position): Figures {
  return {
    risks: [...of.solver.probabilities],
    hints: chanceHintTiles(of.view, of.solver),
  };
}

/**
 * The board with solver help on Scores: the risk, with being safe counting
 * `safety` percent. `nothing` is, per tile, the chance that it is a mine or
 * that opening it proves no tile safe: what the rest of the weight is on.
 */
export function scoresOf(
  of: Position,
  safety = HINT_SAFETY,
): Figures & { readonly nothing: readonly number[] } {
  const progress = progressChances(of.view, of.solver);
  if (progress === null) throw new Error('the position was not counted');
  return {
    risks: [...of.solver.probabilities].map((mine, tile) =>
      riskFigure(mine, progress[tile]!, safety),
    ),
    nothing: [...progress].map((chance) => 1 - chance),
    hints: hintTiles(of.view, of.solver, safety),
  };
}

// --- near the end -----------------------------------------------------------

export interface Endgame extends Position {
  /**
   * The layouts that fit, each as a mask over the board (1 where a mine is):
   * the one in which A is a mine first, the ones in which B is last.
   */
  readonly fits: readonly Uint8Array[];
  /** How many of the layouts opening the tile first wins, by its letter. */
  readonly wins: Readonly<Record<'A' | 'B', number>>;
}

function endgame(): Endgame {
  const at = position(['.1#1', '12#1', '##32', '####'], 4, {
    A: 2,
    B: 8,
    C: 13,
  });
  const { A, B } = at.named as { A: TileIndex; B: TileIndex };
  const listed = listLayouts(at.view, { maxLayouts: 100 });
  if (listed === null) throw new Error('the layouts were not listed');
  const place = (layout: Uint8Array): number =>
    layout[A] === 1 ? 0 : layout[B] === 1 ? 2 : 1;
  const fits = [...listed];
  fits.sort((one, other) => place(one) - place(other));
  // Opened first, A is safe in all layouts but one and shows the same
  // number in each: what is won after it is what the search wins from there.
  const afterA = endgameChoice(
    withOpened(at.view, A, shownIn(at, fits[1]!, A)!),
  );
  const best = endgameChoice(at.view, { prefer: [A] });
  if (afterA === null || best === null) {
    throw new Error('the position was not searched');
  }
  return { ...at, fits, wins: { A: afterA.wins, B: best.wins } };
}

/**
 * What `tile` shows in a layout: the number of mines around it, or `null`
 * where it is a mine itself.
 */
export function shownIn(
  of: { readonly view: BoardView },
  layout: Uint8Array,
  tile: TileIndex,
): number | null {
  if (layout[tile] === 1) return null;
  const { rows, cols } = of.view;
  const row = rowOf(of.view, tile);
  const col = colOf(of.view, tile);
  let around = 0;
  for (let down = -1; down <= 1; down++) {
    for (let right = -1; right <= 1; right++) {
      const r = row + down;
      const c = col + right;
      if (r < 0 || r >= rows || c < 0 || c >= cols) continue;
      around += layout[r * cols + c]!;
    }
  }
  return around;
}

/**
 * A 4×4 game with four mines, five tiles opened (seed 30): five layouts
 * fit, and the least likely mine, A, is not the best tile to open.
 */
export const ENDGAME: Endgame = endgame();

// --- the first click --------------------------------------------------------

/** The sides of a patch of the board that are walls of the board itself. */
export interface Walls {
  readonly top: boolean;
  readonly right: boolean;
  readonly bottom: boolean;
  readonly left: boolean;
}

/**
 * The neighbours of a tile of a patch of a larger board: the ones on the
 * patch, and how many it has in all. The board goes on past every side of
 * the patch that is not a wall, so a tile at such a side has neighbours the
 * patch does not show.
 */
export function patchNeighbours(
  size: GridSize,
  walls: Walls,
  tile: TileIndex,
): { seen: TileIndex[]; count: number } {
  const row = rowOf(size, tile);
  const col = colOf(size, tile);
  const seen: TileIndex[] = [];
  let count = 0;
  for (let down = -1; down <= 1; down++) {
    for (let right = -1; right <= 1; right++) {
      if (down === 0 && right === 0) continue;
      const r = row + down;
      const c = col + right;
      const outside =
        (r < 0 && walls.top) ||
        (r >= size.rows && walls.bottom) ||
        (c < 0 && walls.left) ||
        (c >= size.cols && walls.right);
      if (outside) continue;
      count++;
      if (r >= 0 && r < size.rows && c >= 0 && c < size.cols) {
        seen.push(r * size.cols + c);
      }
    }
  }
  return { seen, count };
}

/**
 * The chance that the first tile opened on the expert board, with only that
 * tile protected, has no mine around it and so opens an area: that none of
 * its `around` neighbours holds one of the 99 mines, which lie anywhere on
 * the other 479 tiles.
 */
export function zeroChance(around: number): number {
  let chance = 1;
  for (let taken = 0; taken < around; taken++) {
    chance *= (380 - taken) / (479 - taken);
  }
  return chance;
}

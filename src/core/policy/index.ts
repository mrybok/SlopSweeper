import { indexOf } from '../board';
import type { SolverResult } from '../solver';
import { CLOSED } from '../types';
import type { BoardView, GridSize, TileIndex } from '../types';
import { endgameChoice } from './endgame';
import {
  lookaheadTiles,
  progressLayouts,
  progressThenProven,
  zeroLayouts,
} from './lookahead';
import type { Score } from './lookahead';
import { borderTiles, safestTiles } from './safest';
import { tradeTiles } from './trade';

/** A position in which nothing is proven safe, so a tile has to be risked. */
export interface Position {
  readonly view: BoardView;
  /** The solver's answer for `view`; not `inconsistent`. */
  readonly solver: SolverResult;
  /**
   * Floats in `[0, 1)`. A policy takes its randomness from here and nowhere
   * else, so that a game can be replayed.
   */
  readonly random: () => number;
  /**
   * Told of each pick a policy makes at random: the tile, and how many
   * tiles, equal by the policy's rule, it was picked among. For whoever
   * plays the game to keep count of; a policy only calls it.
   */
  readonly picked?: (tile: TileIndex, among: number) => void;
}

/**
 * Chooses the tile to open when the solver proves none safe; the first click
 * of a game is such a choice too. Must return a closed, unflagged tile.
 * Opening proven-safe tiles is not a policy's business: it cannot lose and
 * only adds information, so whoever plays the game does it first.
 */
export type GuessPolicy = (position: Position) => TileIndex;

export interface NamedPolicy {
  readonly summary: string;
  readonly guess: GuessPolicy;
}

/** A random one of `tiles`, which the policy's rule holds equal. */
function randomOf(tiles: readonly TileIndex[], position: Position): TileIndex {
  const tile = tiles[Math.floor(position.random() * tiles.length)]!;
  position.picked?.(tile, tiles.length);
  return tile;
}

const first: GuessPolicy = ({ view, solver }) => safestTiles(view, solver)[0]!;

const random: GuessPolicy = (position) =>
  randomOf(safestTiles(position.view, position.solver), position);

/** As `random`, but among equals a corner before a side before the rest. */
const border: GuessPolicy = (position) =>
  randomOf(borderTiles(position.view, position.solver), position);

/**
 * As `random`, but among equals one with the highest `score`, which looks at
 * what opening the tile could show. When the solver's answer or a score is
 * incomplete, plays as `border`.
 */
function lookahead(score: Score): GuessPolicy {
  return (position) =>
    randomOf(lookaheadTiles(position.view, position.solver, score), position);
}

/**
 * The tile worth the most when being safe counts seven times and progress
 * once (`tradeTiles`), whether or not it is a least likely mine; a random
 * one of equals. When the solver's answer or a count is incomplete, plays as
 * `lookahead(progressLayouts)`.
 */
const trade: GuessPolicy = (position) => {
  const { view, solver } = position;
  return randomOf(
    tradeTiles(view, solver) ?? lookaheadTiles(view, solver, progressLayouts),
    position,
  );
};

/**
 * As `otherwise`, but once few layouts are left (`ENDGAME_MAX_LAYOUTS`), the
 * tile that wins the most of them when every move after it is the best one
 * too. The tile `otherwise` takes is kept when no tile wins more, so the two
 * policies part only where the search finds something better.
 */
function endgame(otherwise: GuessPolicy): GuessPolicy {
  return (position) => {
    const prefer = otherwise(position);
    const choice = endgameChoice(position.view, { prefer: [prefer] });
    return choice?.tiles[0] ?? prefer;
  };
}

/**
 * Play without the probabilities: a random closed tile. The tiles the solver
 * proves to be mines are left out, which is still certainty and not
 * probability.
 */
const unweighted: GuessPolicy = (position) => {
  const { view, solver } = position;
  const mines = new Set(solver.mines);
  const tiles: TileIndex[] = [];
  for (let tile = 0; tile < view.cells.length; tile++) {
    if (view.cells[tile] === CLOSED && !mines.has(tile)) tiles.push(tile);
  }
  return randomOf(tiles, position);
};

// The rules put together from the pieces above, each named once: the table
// below and `policyNamed` play them after one first click or another.
const zeroRule = lookahead(zeroLayouts);
const progressRule = lookahead(progressLayouts);
const endgameRule = endgame(progressRule);
const provenRule = endgame(lookahead(progressThenProven));
/** How the hint plays at the levels `full` and `hints`. */
const tradeRule = endgame(trade);

/** Where a game's first click goes. */
type Opening = (size: GridSize) => TileIndex;

const middle = (length: number): number => Math.floor(length / 2);

const corner: Opening = () => 0;
const centreTile: Opening = (size) =>
  indexOf(size, middle(size.rows), middle(size.cols));
// One tile in from the corner each way: the nearest tile to a corner whose
// neighbours are all on the board.
const innerCorner: Opening = (size) =>
  indexOf(size, Math.min(1, size.rows - 1), Math.min(1, size.cols - 1));
const leftEdge: Opening = (size) => indexOf(size, middle(size.rows), 0);
const topEdge: Opening = (size) => indexOf(size, 0, middle(size.cols));
// The left and right sides are the short ones when the board is wider than it
// is tall. On a square board the two openings are the same tile, mirrored.
const shortEdge: Opening = (size) =>
  size.rows <= size.cols ? leftEdge(size) : topEdge(size);
const longEdge: Opening = (size) =>
  size.rows <= size.cols ? topEdge(size) : leftEdge(size);

/** `then`, except that the first click of a game is the tile `at` names. */
function opening(at: Opening, then: GuessPolicy): GuessPolicy {
  return (position) => {
    const { view } = position;
    const untouched = view.cells.every((cell) => cell === CLOSED);
    return untouched ? at(view) : then(position);
  };
}

/** A policy that opens any one tile first: `random-at-3-7`, `trade-at-3-7`. */
const OPENS_AT = /^(random|trade)-at-(\d+)-(\d+)$/;

/**
 * The tile a policy named `...-at-R-C` opens first, as its row and column
 * counted from 0; `null` for any other name. Whether the tile is on the
 * board is for the caller to check: the name does not know the board.
 */
export function openingOf(name: string): { row: number; col: number } | null {
  const match = OPENS_AT.exec(name);
  return match === null
    ? null
    : { row: Number(match[2]), col: Number(match[3]) };
}

/**
 * The policy of a name: one of `POLICIES`, or `random-at-R-C` and
 * `trade-at-R-C`, which play as `random-corner` and `trade-corner` do after
 * opening the tile in row R and column C (from 0) first. They are how the
 * simulator compares every first click, and are not listed.
 */
export function policyNamed(name: string): NamedPolicy | undefined {
  const listed = POLICIES.get(name);
  if (listed !== undefined) return listed;
  const at = openingOf(name);
  if (at === null) return undefined;
  const then = name.startsWith('random-') ? random : tradeRule;
  return {
    summary: `as ${name.startsWith('random-') ? 'random' : 'trade'}-corner, but the first click is row ${at.row}, column ${at.col}, counted from 0`,
    guess: opening((size) => indexOf(size, at.row, at.col), then),
  };
}

/**
 * The policies that can be played by name, as the simulator in `sim/` does.
 * A new heuristic is added here and measured against `trade-corner`, which
 * plays as the hint does.
 */
export const POLICIES: ReadonlyMap<string, NamedPolicy> = new Map([
  [
    'first',
    {
      summary: 'the least likely mine; the first of equals (top left first)',
      guess: first,
    },
  ],
  [
    'random',
    {
      summary:
        'the least likely mine; a random one of equals, the first click included',
      guess: random,
    },
  ],
  [
    'centre',
    {
      summary: 'as first, but the first click is the middle of the board',
      guess: opening(centreTile, first),
    },
  ],
  // The same play after four different first clicks, to compare the clicks.
  [
    'random-corner',
    {
      summary: 'as random, but the first click is a corner',
      guess: opening(corner, random),
    },
  ],
  [
    'random-short-edge',
    {
      summary: 'as random, but the first click is the middle of a short side',
      guess: opening(shortEdge, random),
    },
  ],
  [
    'random-long-edge',
    {
      summary: 'as random, but the first click is the middle of a long side',
      guess: opening(longEdge, random),
    },
  ],
  [
    'random-centre',
    {
      summary: 'as random, but the first click is the middle of the board',
      guess: opening(centreTile, random),
    },
  ],
  [
    'random-inner-corner',
    {
      summary:
        'as random, but the first click is the tile diagonally next to a corner',
      guess: opening(innerCorner, random),
    },
  ],
  // The choice among equals.
  [
    'border-corner',
    {
      summary:
        'as random-corner, but among equals one with the fewest neighbours',
      guess: opening(corner, border),
    },
  ],
  // Looking one move ahead to choose among equals.
  [
    'zero-corner',
    {
      summary:
        'as random-corner, but among equals the one most likely to have no mine next to it',
      guess: opening(corner, zeroRule),
    },
  ],
  [
    'progress-corner',
    {
      summary:
        'as random-corner, but among equals the one most likely to prove another tile safe',
      guess: opening(corner, progressRule),
    },
  ],
  // Trying everything once few layouts are left.
  [
    'endgame-corner',
    {
      summary:
        'as progress-corner, but once few layouts are left, the tile that wins the most of them with the best play after it',
      guess: opening(corner, endgameRule),
    },
  ],
  // A second look at what the first move ahead shows.
  [
    'proven-corner',
    {
      summary:
        'as endgame-corner, but among tiles equally likely to prove another safe, the one that proves the most tiles safe on average',
      guess: opening(corner, provenRule),
    },
  ],
  // Giving up a little safety for a move that tells more.
  [
    'trade-corner',
    {
      summary:
        'as endgame-corner, but while many layouts are left, the tile that is best by its chance of being safe and, for a ninth as much, its chance of proving another safe; how the hint button plays',
      guess: opening(corner, tradeRule),
    },
  ],
  // The same play after other first clicks, to compare the clicks as the
  // hint would play on from them.
  [
    'trade-short-edge',
    {
      summary:
        'as trade-corner, but the first click is the middle of a short side',
      guess: opening(shortEdge, tradeRule),
    },
  ],
  [
    'trade-long-edge',
    {
      summary:
        'as trade-corner, but the first click is the middle of a long side',
      guess: opening(longEdge, tradeRule),
    },
  ],
  [
    'trade-centre',
    {
      summary:
        'as trade-corner, but the first click is the middle of the board',
      guess: opening(centreTile, tradeRule),
    },
  ],
  [
    'trade-inner-corner',
    {
      summary:
        'as trade-corner, but the first click is the tile diagonally next to a corner',
      guess: opening(innerCorner, tradeRule),
    },
  ],
  // What the probabilities are worth: the same play without them.
  [
    'certain-corner',
    {
      summary:
        'opens a corner, then a random tile that is not proven to be a mine',
      guess: opening(corner, unweighted),
    },
  ],
  // The rules above after a first click in the middle of the board. When the
  // first click keeps its neighbours clear (`--start area`) a corner is the
  // worst place to start, so the rules are compared from here; with
  // `random-centre` and `trade-centre` they all open the same tile and so
  // play the same boards.
  [
    'certain-centre',
    {
      summary:
        'as certain-corner, but the first click is the middle of the board',
      guess: opening(centreTile, unweighted),
    },
  ],
  [
    'border-centre',
    {
      summary:
        'as border-corner, but the first click is the middle of the board',
      guess: opening(centreTile, border),
    },
  ],
  [
    'zero-centre',
    {
      summary: 'as zero-corner, but the first click is the middle of the board',
      guess: opening(centreTile, zeroRule),
    },
  ],
  [
    'progress-centre',
    {
      summary:
        'as progress-corner, but the first click is the middle of the board',
      guess: opening(centreTile, progressRule),
    },
  ],
  [
    'endgame-centre',
    {
      summary:
        'as endgame-corner, but the first click is the middle of the board',
      guess: opening(centreTile, endgameRule),
    },
  ],
  [
    'proven-centre',
    {
      summary:
        'as proven-corner, but the first click is the middle of the board',
      guess: opening(centreTile, provenRule),
    },
  ],
]);

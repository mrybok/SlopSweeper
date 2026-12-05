import { indexOf } from '../board';
import type { SolverResult } from '../solver';
import { CLOSED } from '../types';
import type { BoardView, TileIndex } from '../types';
import { safestTiles } from './safest';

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

const first: GuessPolicy = ({ view, solver }) => safestTiles(view, solver)[0]!;

const random: GuessPolicy = (position) => {
  const tiles = safestTiles(position.view, position.solver);
  return tiles[Math.floor(position.random() * tiles.length)]!;
};

const centre: GuessPolicy = (position) => {
  const { view } = position;
  const untouched = view.cells.every((cell) => cell === CLOSED);
  return untouched
    ? indexOf(view, Math.floor(view.rows / 2), Math.floor(view.cols / 2))
    : first(position);
};

/**
 * The policies that can be played by name, as the simulator in `sim/` does.
 * A new heuristic is added here and measured against `first`.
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
        'the least likely mine; a random one of equals, as the hint button does',
      guess: random,
    },
  ],
  [
    'centre',
    {
      summary: 'as first, but the first click is the middle of the board',
      guess: centre,
    },
  ],
]);

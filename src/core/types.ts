/** Position of a tile on the board: `row * cols + col`, 0-based. */
export type TileIndex = number;

/** Anything with board dimensions; both `BoardConfig` and `BoardView` fit. */
export interface GridSize {
  readonly rows: number;
  readonly cols: number;
}

export interface BoardConfig extends GridSize {
  /** Total mines on the board. */
  readonly mines: number;
}

export type GameStatus = 'ready' | 'playing' | 'won' | 'lost';

/**
 * What the first tile opened in a game is protected from when the mines are
 * placed around it:
 *
 * - `tile`: a mine under it. Its neighbours may hold mines.
 * - `area`: a mine under it or next to it, so that it is a zero and opens an
 *   area.
 */
export type StartRule = 'tile' | 'area';

export const START_RULES: readonly StartRule[] = ['tile', 'area'];

/** `BoardView` cell: closed and not flagged. */
export const CLOSED = -1;
/** `BoardView` cell: closed and flagged by the player. */
export const FLAGGED = -2;
/** `BoardView` cell: a mine shown after a loss. */
export const MINE = -3;

/**
 * Whether a `BoardView` cell is a tile not opened yet, flagged or not. The
 * solver and the policies go by this: a flag is the player's guess and says
 * nothing. ("Closed" alone means `CLOSED`: a tile a move may open.)
 */
export function isCovered(cell: number | undefined): boolean {
  return cell === CLOSED || cell === FLAGGED;
}

/**
 * What a player can see. The solver only ever receives this, so it cannot
 * learn where the mines are.
 */
export interface BoardView extends GridSize {
  /** Total mines on the board. */
  readonly mines: number;
  /** Per tile: `0`–`8` for an open tile, otherwise `CLOSED`, `FLAGGED` or `MINE`. */
  readonly cells: Int8Array;
}

/**
 * Full game state, including the hidden mine layout. Immutable: the functions
 * in `game.ts` return a new object (or the same one when nothing changed) and
 * never write to these arrays after creating them.
 *
 * `mineMask`, `numbers` and `tiles` are the engine's own representation. Code
 * outside `core/` should read the board through `toView`.
 */
export interface GameState {
  readonly config: BoardConfig;
  readonly status: GameStatus;
  /** Number of flagged tiles. May exceed `config.mines`. */
  readonly flagCount: number;
  /** Number of open tiles. */
  readonly openCount: number;
  /** The mine that ended the game, or `null`. */
  readonly exploded: TileIndex | null;

  /** Seed used to place mines on the first reveal. */
  readonly seed: number;
  /** What that first reveal is protected from. */
  readonly start: StartRule;
  /** False until the first reveal of a game made by `createGame`. */
  readonly minesPlaced: boolean;
  /** Per tile: 1 if it holds a mine. */
  readonly mineMask: Uint8Array;
  /** Per tile: count of adjacent mines. */
  readonly numbers: Uint8Array;
  /** Per tile: 0 closed, 1 open, 2 flagged. */
  readonly tiles: Uint8Array;
}

import { maxMines, neighbours, tileCount } from './board';
import { createRng } from './rng';
import {
  CLOSED,
  FLAGGED,
  MINE,
  type BoardConfig,
  type BoardView,
  type GameState,
  type GameStatus,
  type StartRule,
  type TileIndex,
} from './types';

const TILE_CLOSED = 0;
const TILE_OPEN = 1;
const TILE_FLAGGED = 2;

function validateConfig(config: BoardConfig, start: StartRule): void {
  const { rows, cols, mines } = config;
  if (!Number.isInteger(rows) || rows < 1) {
    throw new RangeError(`rows must be a positive integer, got ${rows}`);
  }
  if (!Number.isInteger(cols) || cols < 1) {
    throw new RangeError(`cols must be a positive integer, got ${cols}`);
  }
  const most = maxMines(config, start);
  if (!Number.isInteger(mines) || mines < 0 || mines > most) {
    throw new RangeError(
      `mines must be an integer from 0 to ${most}, got ${mines}`,
    );
  }
}

function assertIndex(state: GameState, index: TileIndex): void {
  if (
    !Number.isInteger(index) ||
    index < 0 ||
    index >= tileCount(state.config)
  ) {
    throw new RangeError(`tile index out of range: ${index}`);
  }
}

/** Whether a game with this status is still on: moves are still taken. */
export function isActive(status: GameStatus): boolean {
  return status === 'ready' || status === 'playing';
}

function countNumbers(config: BoardConfig, mineMask: Uint8Array): Uint8Array {
  const numbers = new Uint8Array(mineMask.length);
  for (let index = 0; index < mineMask.length; index++) {
    if (mineMask[index] !== 1) continue;
    for (const next of neighbours(config, index)) {
      numbers[next] = numbers[next]! + 1;
    }
  }
  return numbers;
}

function newState(
  config: BoardConfig,
  seed: number,
  start: StartRule,
  mineMask: Uint8Array | null,
): GameState {
  const total = tileCount(config);
  const mask = mineMask ?? new Uint8Array(total);
  return {
    config: { rows: config.rows, cols: config.cols, mines: config.mines },
    status: 'ready',
    flagCount: 0,
    openCount: 0,
    exploded: null,
    seed,
    start,
    minesPlaced: mineMask !== null,
    mineMask: mask,
    numbers: countNumbers(config, mask),
    tiles: new Uint8Array(total),
  };
}

/**
 * A new game with every tile closed. Mines are not placed yet: the first
 * `reveal` places them, so that the first tile clicked is never a mine, and
 * under the `area` rule no tile next to it either. That rule leaves room for
 * fewer mines (`maxMines`).
 */
export function createGame(
  config: BoardConfig,
  seed: number,
  start: StartRule = 'tile',
): GameState {
  validateConfig(config, start);
  return newState(config, seed, start, null);
}

/**
 * A new game with a fixed mine layout, for tests and fixtures. The first
 * reveal does not move the mines, so it can lose.
 */
export function createGameWithMines(
  config: BoardConfig,
  mines: readonly TileIndex[],
): GameState {
  validateConfig(config, 'tile');
  if (mines.length !== config.mines) {
    throw new RangeError(
      `config.mines is ${config.mines} but ${mines.length} mine positions were given`,
    );
  }
  const total = tileCount(config);
  const mask = new Uint8Array(total);
  for (const index of mines) {
    if (!Number.isInteger(index) || index < 0 || index >= total) {
      throw new RangeError(`mine index out of range: ${index}`);
    }
    if (mask[index] === 1) {
      throw new RangeError(`duplicate mine index: ${index}`);
    }
    mask[index] = 1;
  }
  return newState(config, 0, 'tile', mask);
}

/**
 * Places the mines by a partial Fisher–Yates shuffle over every tile except
 * `clicked` and, under the `area` rule, its neighbours. Under the `tile`
 * rule the neighbours of `clicked` are not protected.
 */
function placeMines(state: GameState, clicked: TileIndex): GameState {
  const { config } = state;
  const total = tileCount(config);
  const kept = new Uint8Array(total);
  kept[clicked] = 1;
  if (state.start === 'area') {
    for (const next of neighbours(config, clicked)) kept[next] = 1;
  }
  const pool: TileIndex[] = [];
  for (let index = 0; index < total; index++) {
    if (kept[index] !== 1) pool.push(index);
  }
  const random = createRng(state.seed);
  const mineMask = new Uint8Array(total);
  for (let i = 0; i < config.mines; i++) {
    const j = i + Math.floor(random() * (pool.length - i));
    const picked = pool[j]!;
    pool[j] = pool[i]!;
    pool[i] = picked;
    mineMask[picked] = 1;
  }
  return {
    ...state,
    minesPlaced: true,
    mineMask,
    numbers: countNumbers(config, mineMask),
  };
}

/**
 * Opens each target that is still closed and unflagged, flood-filling from
 * zeros, then settles the status. A target holding a mine loses the game; the
 * other targets are still opened. Mines must already be placed.
 */
function openTiles(state: GameState, targets: readonly TileIndex[]): GameState {
  const { config, mineMask, numbers } = state;
  const tiles = state.tiles.slice();
  let openCount = state.openCount;
  let exploded: TileIndex | null = null;
  const stack: TileIndex[] = [];

  for (const target of targets) {
    if (tiles[target] !== TILE_CLOSED) continue;
    if (mineMask[target] === 1) {
      exploded ??= target;
      continue;
    }
    tiles[target] = TILE_OPEN;
    openCount++;
    stack.push(target);
    let current: TileIndex | undefined;
    while ((current = stack.pop()) !== undefined) {
      // Only a zero spreads, and a zero has no mines around it, so every
      // closed neighbour is safe to open. Flagged neighbours are left alone.
      if (numbers[current] !== 0) continue;
      for (const next of neighbours(config, current)) {
        if (tiles[next] !== TILE_CLOSED) continue;
        tiles[next] = TILE_OPEN;
        openCount++;
        stack.push(next);
      }
    }
  }

  let status: GameStatus = 'playing';
  if (exploded !== null) {
    status = 'lost';
  } else if (openCount === tileCount(config) - config.mines) {
    status = 'won';
  }
  return { ...state, status, tiles, openCount, exploded };
}

/**
 * Opens a closed, unflagged tile. The first reveal of a game places the mines.
 * Returns the same state when there is nothing to do.
 */
export function reveal(state: GameState, index: TileIndex): GameState {
  assertIndex(state, index);
  if (!isActive(state.status) || state.tiles[index] !== TILE_CLOSED) {
    return state;
  }
  const placed = state.minesPlaced ? state : placeMines(state, index);
  return openTiles(placed, [index]);
}

/** Flags a closed tile or unflags a flagged one. */
export function toggleFlag(state: GameState, index: TileIndex): GameState {
  assertIndex(state, index);
  if (!isActive(state.status)) return state;
  const tile = state.tiles[index];
  if (tile !== TILE_CLOSED && tile !== TILE_FLAGGED) return state;
  const tiles = state.tiles.slice();
  const flagging = tile === TILE_CLOSED;
  tiles[index] = flagging ? TILE_FLAGGED : TILE_CLOSED;
  return {
    ...state,
    tiles,
    flagCount: state.flagCount + (flagging ? 1 : -1),
  };
}

/**
 * On an open number whose adjacent flag count equals it, opens the remaining
 * closed neighbours. A wrong flag therefore loses; if several neighbours are
 * mines, `exploded` is the first in neighbour order.
 */
export function chord(state: GameState, index: TileIndex): GameState {
  assertIndex(state, index);
  if (state.status !== 'playing' || state.tiles[index] !== TILE_OPEN) {
    return state;
  }
  const number = state.numbers[index];
  if (number === 0) return state;
  const around = neighbours(state.config, index);
  let flags = 0;
  const targets: TileIndex[] = [];
  for (const next of around) {
    const tile = state.tiles[next];
    if (tile === TILE_FLAGGED) flags++;
    else if (tile === TILE_CLOSED) targets.push(next);
  }
  if (flags !== number || targets.length === 0) return state;
  return openTiles(state, targets);
}

/**
 * Ends a game in progress as a loss without opening anything, for the time
 * limit. `exploded` stays `null`. A game that is not `playing` is returned
 * unchanged.
 */
export function forfeit(state: GameState): GameState {
  if (state.status !== 'playing') return state;
  return { ...state, status: 'lost' };
}

/** The board as the player sees it. After a loss, unflagged mines are shown. */
export function toView(state: GameState): BoardView {
  const { config, tiles, numbers, mineMask } = state;
  const lost = state.status === 'lost';
  const cells = new Int8Array(tiles.length);
  for (let index = 0; index < tiles.length; index++) {
    const tile = tiles[index];
    if (tile === TILE_OPEN) {
      cells[index] = numbers[index]!;
    } else if (tile === TILE_FLAGGED) {
      cells[index] = FLAGGED;
    } else if (lost && mineMask[index] === 1) {
      cells[index] = MINE;
    } else {
      cells[index] = CLOSED;
    }
  }
  return { rows: config.rows, cols: config.cols, mines: config.mines, cells };
}

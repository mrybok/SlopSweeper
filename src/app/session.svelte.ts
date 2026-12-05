import {
  chord,
  createGame,
  forfeit,
  reveal,
  toggleFlag,
  toView,
} from '../core/game';
import type { SolverResult } from '../core/solver';
import { CLOSED, FLAGGED } from '../core/types';
import type { BoardConfig, GameState, TileIndex } from '../core/types';
import {
  assistAtLeast,
  DEFAULT_ASSIST,
  higherAssist,
  loadAssist,
  saveAssist,
  timeKey,
} from './assist';
import type { AssistLevel } from './assist';
import {
  browserStorage,
  getBestTime,
  recordTime,
  resetBestTime,
} from './bestTimes';
import type { StorageLike } from './bestTimes';
import { MODES } from './modes';
import { createSolverClient } from './solverClient';
import type { SolverClient } from './solverClient';
import { formatTime, TIME_LIMIT_MS } from './time';

export interface Outcome {
  readonly status: 'won' | 'lost';
  /** How long the game took. */
  readonly timeMs: number;
  /**
   * The most solver help that was on at any point of the game. Best times are
   * kept per board and per level, and the game counts under this one.
   */
  readonly assist: AssistLevel;
  /**
   * Best time for this board at that level, this game included; `null` if
   * there is none.
   */
  readonly bestMs: number | null;
  readonly isNewBest: boolean;
}

/** Time source, replaceable in tests. */
export interface Clock {
  now(): number;
  /** Calls `tick` every `ms` milliseconds until the returned function is called. */
  every(ms: number, tick: () => void): () => void;
}

const systemClock: Clock = {
  now: () => Date.now(),
  every(ms, tick) {
    const handle = setInterval(tick, ms);
    return () => clearInterval(handle);
  },
};

function freshSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0]!;
}

export interface SessionOptions {
  /** Board of the first game. Defaults to easy. */
  config?: BoardConfig;
  /** Solver help to start with. Defaults to the level remembered in storage. */
  assist?: AssistLevel;
  solverClient?: SolverClient;
  clock?: Clock;
  /** Where best times and the assist level are kept; `null` keeps nothing. */
  storage?: StorageLike | null;
  /** Builds each new game. Defaults to a randomly seeded `createGame`. */
  createGame?: (config: BoardConfig) => GameState;
  /** Source of randomness for hints, in [0, 1). */
  random?: () => number;
}

/**
 * One player's sitting: the current game, the solver's latest view of it, the
 * timer and the result. Everything is driven by calling its methods; it has
 * no effects of its own, so it works the same inside and outside a component.
 */
export class GameSession {
  /** The game itself. Replaced, never mutated. */
  game: GameState;
  /**
   * The latest solver result. Between a move and the answer to it, this still
   * describes the position before the move; after the game ends, the position
   * before the last move.
   */
  solver: SolverResult | null = $state.raw(null);
  /** True while a solve is in flight. */
  solving = $state(false);
  elapsedMs = $state(0);
  /** A tile suggested by `requestHint`, until the next move. */
  hint: TileIndex | null = $state(null);
  /** Set when the game ends. */
  outcome: Outcome | null = $state.raw(null);
  /**
   * How much of the solver the player is shown. The solver runs at every
   * level; this decides what is done with its answers. Set with `setAssist`.
   */
  assist: AssistLevel = $state(DEFAULT_ASSIST);
  /** The highest level that has been on during the current game. */
  assistUsed: AssistLevel = $state(DEFAULT_ASSIST);

  // `$derived.by` throughout: these read `game`, which the constructor sets.
  readonly view = $derived.by(() => toView(this.game));
  readonly config = $derived.by(() => this.game.config);
  readonly status = $derived.by(() => this.game.status);
  /** Mines minus flags; negative when the player has over-flagged. */
  readonly minesRemaining = $derived.by(
    () => this.game.config.mines - this.game.flagCount,
  );
  readonly timeText = $derived.by(() => formatTime(this.elapsedMs));

  readonly #client: SolverClient;
  readonly #clock: Clock;
  readonly #storage: StorageLike | null;
  readonly #createGame: (config: BoardConfig) => GameState;
  readonly #random: () => number;
  /** Bumped whenever earlier solver answers stop being wanted. */
  #generation = 0;
  #startedAt: number | null = null;
  #stopTicking: (() => void) | null = null;

  constructor(options: SessionOptions = {}) {
    this.#client = options.solverClient ?? createSolverClient();
    this.#clock = options.clock ?? systemClock;
    this.#storage =
      options.storage === undefined ? browserStorage() : options.storage;
    this.#createGame =
      options.createGame ?? ((config) => createGame(config, freshSeed()));
    this.#random = options.random ?? Math.random;
    this.assist = options.assist ?? loadAssist(this.#storage);
    this.assistUsed = this.assist;
    this.game = $state.raw(this.#createGame(options.config ?? MODES.easy));
  }

  /** Starts over, on the same board unless another is given. */
  newGame(config: BoardConfig = this.game.config): void {
    this.#stopTimer();
    this.#abandonSolve();
    this.game = this.#createGame(config);
    this.solver = null;
    this.elapsedMs = 0;
    this.hint = null;
    this.outcome = null;
    this.assistUsed = this.assist;
  }

  /**
   * Changes how much solver help is shown, and remembers the choice. A game
   * in progress counts under the highest level it has seen, so help cannot be
   * switched on for a look and off again before the time is recorded.
   */
  setAssist(level: AssistLevel): void {
    this.assist = level;
    saveAssist(level, this.#storage);
    const { status } = this.game;
    if (status === 'ready') {
      // Nothing has been shown yet.
      this.assistUsed = level;
    } else if (status === 'playing') {
      this.assistUsed = higherAssist(this.assistUsed, level);
      // A mine proven for an earlier position is still a mine.
      if (level === 'auto-flag' && this.solver !== null) {
        this.#flagProvenMines(this.solver);
      }
    }
    if (level === 'off') this.hint = null;
  }

  reveal(index: TileIndex): void {
    this.#move(reveal(this.game, index));
  }

  chord(index: TileIndex): void {
    this.#move(chord(this.game, index));
  }

  /** Flags never change what the solver says, so no solve follows. */
  toggleFlag(index: TileIndex): void {
    this.game = toggleFlag(this.game, index);
  }

  /**
   * Suggests a tile to open: one the solver has proven safe if there is one,
   * otherwise one of the least likely mines, chosen at random among equals.
   * Before any solver result every closed tile is as good as another. With
   * solver help off there are no hints.
   */
  requestHint(): void {
    const { status } = this.game;
    if (status !== 'ready' && status !== 'playing') return;
    if (this.assist === 'off') return;
    const cells = this.view.cells;
    const probabilities = this.solver?.probabilities;

    // A tile the solver gave no value is ranked by the average over all such
    // tiles. That average is known even when the tiles' own values are not:
    // the known values add up to the mines expected on their tiles, and the
    // rest of the mines are on the rest of the closed tiles.
    let knownMines = 0;
    let unknownTiles = 0;
    for (let index = 0; index < cells.length; index++) {
      if (cells[index] !== CLOSED && cells[index] !== FLAGGED) continue;
      const p = probabilities?.[index] ?? Number.NaN;
      if (Number.isNaN(p)) unknownTiles++;
      else knownMines += p;
    }
    const unknownRank =
      unknownTiles === 0
        ? 1
        : Math.min(
            1,
            Math.max(0, (this.view.mines - knownMines) / unknownTiles),
          );

    // Rank 0 for proven safe, the probability otherwise. Proven mines are
    // never offered.
    let best: TileIndex[] = [];
    let bestRank = Infinity;
    for (let index = 0; index < cells.length; index++) {
      if (cells[index] !== CLOSED) continue;
      const p = probabilities?.[index] ?? Number.NaN;
      if (p === 1) continue;
      const rank = Number.isNaN(p) ? unknownRank : p;
      if (rank < bestRank) {
        best = [index];
        bestRank = rank;
      } else if (rank === bestRank) {
        best.push(index);
      }
    }
    this.hint = best[Math.floor(this.#random() * best.length)] ?? null;
  }

  /**
   * Forgets the best time of the current board at the level the finished
   * game counted under, or the current game's level if none has finished.
   */
  resetBestTime(): void {
    const level = this.outcome?.assist ?? this.assistUsed;
    resetBestTime(timeKey(this.game.config, level), this.#storage);
    if (this.outcome !== null) {
      this.outcome = { ...this.outcome, bestMs: null, isNewBest: false };
    }
  }

  /** Stops the timer and the solver worker. The session is not usable after. */
  dispose(): void {
    this.#stopTimer();
    this.#generation++;
    this.#client.dispose();
  }

  /** Common tail of the moves that can open tiles. */
  #move(next: GameState): void {
    if (next === this.game) return;
    const first = this.game.status === 'ready';
    this.game = next;
    this.hint = null;
    if (first) this.#startTimer();
    if (next.status === 'playing') this.#requestSolve();
    else this.#finish();
  }

  #requestSolve(): void {
    const generation = ++this.#generation;
    this.solving = true;
    void this.#client.solve(this.view).then((result) => {
      // `null` means overtaken or cancelled; so does an old generation.
      if (result === null || generation !== this.#generation) return;
      this.solving = false;
      this.solver = result;
      if (assistAtLeast(this.assist, 'auto-flag')) {
        this.#flagProvenMines(result);
      }
    });
  }

  #abandonSolve(): void {
    this.#generation++;
    this.#client.cancel();
    this.solving = false;
  }

  #flagProvenMines(result: SolverResult): void {
    let game = this.game;
    const cells = this.view.cells;
    for (const tile of result.mines) {
      if (cells[tile] === CLOSED) game = toggleFlag(game, tile);
    }
    this.game = game;
  }

  #startTimer(): void {
    this.#startedAt = this.#clock.now();
    this.#stopTicking = this.#clock.every(1000, () => {
      this.elapsedMs = this.#elapsed();
      if (this.elapsedMs >= TIME_LIMIT_MS) {
        this.game = forfeit(this.game);
        this.#finish();
      }
    });
  }

  #stopTimer(): void {
    this.#stopTicking?.();
    this.#stopTicking = null;
    this.#startedAt = null;
  }

  #elapsed(): number {
    if (this.#startedAt === null) return this.elapsedMs;
    return Math.min(this.#clock.now() - this.#startedAt, TIME_LIMIT_MS);
  }

  #finish(): void {
    const timeMs = this.#elapsed();
    this.#stopTimer();
    this.#abandonSolve();
    this.elapsedMs = timeMs;
    this.hint = null;

    const assist = this.assistUsed;
    const key = timeKey(this.game.config, assist);
    if (this.game.status === 'won') {
      const { best, isNewBest } = recordTime(key, timeMs, this.#storage);
      this.outcome = { status: 'won', timeMs, assist, bestMs: best, isNewBest };
    } else {
      this.outcome = {
        status: 'lost',
        timeMs,
        assist,
        bestMs: getBestTime(key, this.#storage),
        isNewBest: false,
      };
    }
  }
}

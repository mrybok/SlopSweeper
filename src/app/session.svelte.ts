import {
  chord,
  createGame,
  forfeit,
  reveal,
  toggleFlag,
  toView,
} from '../core/game';
import type { SolverResult } from '../core/solver';
import { CLOSED } from '../core/types';
import type { BoardConfig, GameState, TileIndex } from '../core/types';
import {
  browserStorage,
  getBestTime,
  recordTime,
  resetBestTime,
} from './bestTimes';
import type { StorageLike } from './bestTimes';
import { bestTimeKey, MODES } from './modes';
import { createSolverClient } from './solverClient';
import type { SolverClient } from './solverClient';
import { formatTime, TIME_LIMIT_MS } from './time';

export interface Outcome {
  readonly status: 'won' | 'lost';
  /** How long the game took. */
  readonly timeMs: number;
  /** Best time for this board, this game included; `null` if there is none. */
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
  solverClient?: SolverClient;
  clock?: Clock;
  /** Where best times are kept; `null` keeps none. */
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
  /** Flag tiles as soon as the solver proves them to be mines. */
  autoFlag = $state(true);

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
   * Before any solver result every closed tile is as good as another.
   */
  requestHint(): void {
    const { status } = this.game;
    if (status !== 'ready' && status !== 'playing') return;
    const cells = this.view.cells;
    const probabilities = this.solver?.probabilities;

    // Rank 0 for proven safe, the probability otherwise; tiles without a
    // value rank after every tile that has one. Proven mines are never offered.
    let best: TileIndex[] = [];
    let bestRank = Infinity;
    for (let index = 0; index < cells.length; index++) {
      if (cells[index] !== CLOSED) continue;
      const p = probabilities?.[index] ?? Number.NaN;
      if (p === 1) continue;
      const rank = Number.isNaN(p) ? 1 : p;
      if (rank < bestRank) {
        best = [index];
        bestRank = rank;
      } else if (rank === bestRank) {
        best.push(index);
      }
    }
    this.hint = best[Math.floor(this.#random() * best.length)] ?? null;
  }

  /** Forgets the best time of the current board. */
  resetBestTime(): void {
    resetBestTime(bestTimeKey(this.game.config), this.#storage);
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
      if (this.autoFlag) this.#flagProvenMines(result);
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

    const key = bestTimeKey(this.game.config);
    if (this.game.status === 'won') {
      const { best, isNewBest } = recordTime(key, timeMs, this.#storage);
      this.outcome = { status: 'won', timeMs, bestMs: best, isNewBest };
    } else {
      this.outcome = {
        status: 'lost',
        timeMs,
        bestMs: getBestTime(key, this.#storage),
        isNewBest: false,
      };
    }
  }
}

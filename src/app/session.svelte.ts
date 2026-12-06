import {
  chord,
  createGame,
  forfeit,
  reveal,
  toggleFlag,
  toView,
} from '../core/game';
import { borderTiles } from '../core/policy/safest';
import type { SolverResult } from '../core/solver';
import { CLOSED } from '../core/types';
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
import { DEFAULT_MODE, loadBoard, modeOf, saveBoard } from './board';
import type { BoardMode } from './board';
import { clampConfig, presetConfig } from './modes';
import type { PresetId } from './modes';
import { NO_GAMES, recordResult, resetTally } from './results';
import type { Tally } from './results';
import { DEFAULT_SAFETY, loadSafety, saveSafety, toSafety } from './safety';
import { DEFAULT_THEME, loadTheme, saveTheme } from './theme';
import type { Theme } from './theme';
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
  /**
   * The games won and lost on this board at that level, this game included.
   */
  readonly tally: Tally;
  /**
   * Whether the solver opened tiles for the player during the game
   * (`openSafe`). The time of such a game is not kept.
   */
  readonly cheated: boolean;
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

/** Whether the window is at least as wide as it is tall. */
function windowIsLandscape(): boolean {
  return (
    typeof window === 'undefined' || window.innerWidth >= window.innerHeight
  );
}

export interface SessionOptions {
  /** Board of the first game. Defaults to the one remembered in storage. */
  config?: BoardConfig;
  /** Solver help to start with. Defaults to the level remembered in storage. */
  assist?: AssistLevel;
  /** Weight of safety to start with. Defaults to the one remembered in storage. */
  safety?: number;
  /** Theme to start with. Defaults to the one remembered in storage. */
  theme?: Theme;
  solverClient?: SolverClient;
  clock?: Clock;
  /** Where best times and the player's settings are kept; `null` keeps nothing. */
  storage?: StorageLike | null;
  /** Builds each new game. Defaults to a randomly seeded `createGame`. */
  createGame?: (config: BoardConfig) => GameState;
  /** Source of randomness for hints, in [0, 1). */
  random?: () => number;
  /**
   * Whether the screen is wider than tall right now, which decides the way
   * round the difficult board lies. Defaults to asking the window.
   */
  landscape?: () => boolean;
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
  /**
   * For the position `solver` describes: per tile, the chance that it is safe
   * and that opening it proves another tile safe. `null` when it was not
   * asked for (help off, or safety at 100), when a tile is proven safe, and
   * when it could not be worked out. Arrives with `solver`, in one answer.
   */
  progress: Float64Array | null = $state.raw(null);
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
  /**
   * How much being safe counts against progress, in percent (`safety.ts`):
   * in the figures on the tiles and in hints. Set with `setSafety`.
   */
  safety: number = $state(DEFAULT_SAFETY);
  /**
   * The colours the page is drawn in (`theme.ts`). The session only keeps
   * the choice; the page applies it. Set with `setTheme`.
   */
  theme: Theme = $state(DEFAULT_THEME);
  /**
   * The board the player chose, by the button it was chosen with. Custom
   * stays chosen even while its size happens to match a preset. Set with
   * `playPreset`, `chooseCustom` and `playCustom`.
   */
  mode: BoardMode = $state(DEFAULT_MODE);
  /**
   * Whether the solver has opened tiles for the player in the current game
   * (`openSafe`). The time of such a game is not kept.
   */
  cheated = $state(false);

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
  readonly #landscape: () => boolean;
  /** Bumped whenever earlier solver answers stop being wanted. */
  #generation = 0;
  /** Whether the latest solve of this position asked for `progress` too. */
  #progressAsked = false;
  /** Whether the position has had an answer from the solver yet. */
  #answered = false;
  /**
   * Bumped whenever the tiles a hint may point at change: a move, a flag, a
   * new game. An answer asked for under an earlier number is dropped.
   */
  #hintPosition = 0;
  /** The tiles a hint may point at in this position, once the worker has named them. */
  #hintTiles: TileIndex[] | null = null;
  /** True while the worker is working them out. */
  #hintAsked = false;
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
    this.safety =
      options.safety === undefined
        ? loadSafety(this.#storage)
        : toSafety(options.safety);
    this.theme = options.theme ?? loadTheme(this.#storage);
    this.#landscape = options.landscape ?? windowIsLandscape;
    const board =
      options.config === undefined
        ? loadBoard(this.#storage, this.#landscape())
        : { mode: modeOf(options.config), config: options.config };
    this.mode = board.mode;
    this.game = $state.raw(this.#createGame(board.config));
  }

  /** Starts over, on the same board unless another is given. */
  newGame(config: BoardConfig = this.game.config): void {
    this.#stopTimer();
    this.#abandonSolve();
    this.game = this.#createGame(config);
    this.solver = null;
    this.progress = null;
    this.#progressAsked = false;
    this.elapsedMs = 0;
    this.#dropHint();
    this.outcome = null;
    this.assistUsed = this.assist;
    this.cheated = false;
  }

  /**
   * Starts a game on a preset board, and remembers the choice. The difficult
   * board lies along the longer side of the screen as it is right now.
   */
  playPreset(id: PresetId): void {
    this.mode = id;
    this.newGame(presetConfig(id, this.#landscape()));
    this.#saveBoard();
  }

  /**
   * Makes the board in play the player's own, to change from there, and
   * remembers that. The game goes on.
   */
  chooseCustom(): void {
    if (this.mode === 'custom') return;
    this.mode = 'custom';
    this.#saveBoard();
  }

  /**
   * Starts a game on a board of the player's own, forced into the custom
   * limits, and remembers the board.
   */
  playCustom(config: BoardConfig): void {
    this.mode = 'custom';
    this.newGame(clampConfig(config));
    this.#saveBoard();
  }

  #saveBoard(): void {
    saveBoard({ mode: this.mode, config: this.game.config }, this.#storage);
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
    if (level === 'off') this.#dropHint();
    this.#askForProgress();
  }

  /**
   * Changes how much being safe counts against progress, in percent, and
   * remembers the choice. The figures on the tiles follow at once, and so
   * does the next hint.
   */
  setSafety(percent: number): void {
    const safety = toSafety(percent);
    if (safety === this.safety) return;
    this.safety = safety;
    saveSafety(safety, this.#storage);
    // A hint that is showing was chosen by the old weight.
    this.#dropHint();
    this.#askForProgress();
  }

  /** Changes the theme, and remembers the choice. The game is not touched. */
  setTheme(theme: Theme): void {
    this.theme = theme;
    saveTheme(theme, this.#storage);
  }

  reveal(index: TileIndex): void {
    this.#move(reveal(this.game, index));
  }

  chord(index: TileIndex): void {
    this.#move(chord(this.game, index));
  }

  /**
   * Opens every closed tile the solver has proven safe, as one move: what
   * the player could do by hand, done for them. A game in which it opened
   * anything is marked (`cheated`) and its time is not kept. A flagged tile
   * stays closed, as it does under a click. With solver help off it does
   * nothing.
   *
   * The tiles are those of `solver`, which may describe the position before
   * the last move; a tile proven safe then is safe still.
   */
  openSafe(): void {
    if (this.assist === 'off' || this.game.status !== 'playing') return;
    if (this.solver === null) return;
    const cells = this.view.cells;
    let game = this.game;
    for (const tile of this.solver.safe) {
      if (cells[tile] === CLOSED) game = reveal(game, tile);
    }
    if (game === this.game) return;
    this.cheated = true;
    this.#move(game);
  }

  /** Flags never change what the solver says, so no solve follows. */
  toggleFlag(index: TileIndex): void {
    const next = toggleFlag(this.game, index);
    if (next === this.game) return;
    this.game = next;
    // A flagged tile is never hinted at, so the tiles to choose from changed.
    // A hint that is showing stays.
    this.#forgetHintTiles();
  }

  /**
   * Suggests a tile to open: one the solver has proven safe if there is one,
   * otherwise the tile that is best by its chance of being safe and its
   * chance of proving another tile safe, weighed by `safety`; a random one of
   * equals. Near the end of a game it is the tile that wins most often with
   * the best play after it. Either may be a tile that is not a least likely
   * mine (`hintTiles` has the rule in full). Before the first move it is a
   * corner. With solver help off there are no hints.
   *
   * Before the first move the hint is set at once. After it the worker names
   * the tiles, so `hint` is set a moment later; asking again in the same
   * position picks again among the same tiles without asking the worker.
   */
  requestHint(): void {
    const { status } = this.game;
    if (status !== 'ready' && status !== 'playing') return;
    if (this.assist === 'off') return;
    if (status === 'ready') {
      this.#pickHint(borderTiles(this.view, null));
      return;
    }
    if (this.#hintTiles !== null) {
      this.#pickHint(this.#hintTiles);
      return;
    }
    if (this.#hintAsked) return;
    this.#hintAsked = true;
    const position = this.#hintPosition;
    void this.#client.hint(this.view, this.safety).then((tiles) => {
      if (position !== this.#hintPosition) return;
      this.#hintAsked = false;
      // `null`: the worker failed. The next request asks again.
      if (tiles === null) return;
      this.#hintTiles = tiles;
      this.#pickHint(tiles);
    });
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

  /**
   * Forgets the games won and lost on the current board at the level the
   * finished game counted under, that game included.
   */
  resetTally(): void {
    const level = this.outcome?.assist ?? this.assistUsed;
    resetTally(timeKey(this.game.config, level), this.#storage);
    if (this.outcome !== null) {
      this.outcome = { ...this.outcome, tally: NO_GAMES };
    }
  }

  /** Stops the timer and the solver worker. The session is not usable after. */
  dispose(): void {
    this.#stopTimer();
    this.#generation++;
    this.#forgetHintTiles();
    this.#client.dispose();
  }

  /** Common tail of the moves that can open tiles. */
  #move(next: GameState): void {
    if (next === this.game) return;
    const first = this.game.status === 'ready';
    this.game = next;
    this.#dropHint();
    if (first) this.#startTimer();
    if (next.status === 'playing') this.#requestSolve();
    else this.#finish();
  }

  /**
   * `again`: the position has been solved before and only its progress
   * chances are new. Nothing is flagged then: the mines were flagged the
   * first time, and a flag the player has taken off since stays off.
   */
  #requestSolve(again = false): void {
    const generation = ++this.#generation;
    this.solving = true;
    if (!again) this.#answered = false;
    this.#progressAsked = this.#wantsProgress();
    void this.#client.solve(this.view, this.#progressAsked).then((solved) => {
      // `null` means overtaken or cancelled; so does an old generation.
      if (solved === null || generation !== this.#generation) return;
      this.solving = false;
      this.#answered = true;
      this.solver = solved.result;
      this.progress = solved.progress;
      if (!again && assistAtLeast(this.assist, 'auto-flag')) {
        this.#flagProvenMines(solved.result);
      }
    });
  }

  /**
   * Whether the tiles show anything that needs the progress chances. They
   * cost many solves, so they are not worked out for nothing.
   */
  #wantsProgress(): boolean {
    return this.assist !== 'off' && this.safety < 100;
  }

  /**
   * Solves the position again when its progress chances have become wanted
   * since it was solved: help was switched on, or safety moved off 100.
   */
  #askForProgress(): void {
    if (this.game.status !== 'playing') return;
    if (this.#progressAsked || !this.#wantsProgress()) return;
    // An answer still on its way is overtaken, and its flags come with this.
    this.#requestSolve(this.#answered);
  }

  #abandonSolve(): void {
    this.#generation++;
    this.#client.cancel();
    this.solving = false;
  }

  /** Points the hint at one of `tiles` that is still closed and unflagged. */
  #pickHint(tiles: readonly TileIndex[]): void {
    const cells = this.view.cells;
    const closed = tiles.filter((tile) => cells[tile] === CLOSED);
    this.hint = closed[Math.floor(this.#random() * closed.length)] ?? null;
  }

  /** Drops what is known or on its way about the hint of an earlier position. */
  #forgetHintTiles(): void {
    this.#hintPosition++;
    this.#hintTiles = null;
    this.#hintAsked = false;
  }

  #dropHint(): void {
    this.hint = null;
    this.#forgetHintTiles();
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
    this.#dropHint();

    const assist = this.assistUsed;
    const { cheated } = this;
    const key = timeKey(this.game.config, assist);
    const { status } = this.game;
    // Every game that ends is counted, one the solver opened tiles in too:
    // that changes how fast a game is played, not whether it is won.
    const tally = recordResult(key, status === 'won', this.#storage);
    if (status === 'won' && !cheated) {
      const { best, isNewBest } = recordTime(key, timeMs, this.#storage);
      this.outcome = {
        status,
        timeMs,
        assist,
        bestMs: best,
        isNewBest,
        tally,
        cheated,
      };
    } else {
      this.outcome = {
        status: status === 'won' ? 'won' : 'lost',
        timeMs,
        assist,
        bestMs: getBestTime(key, this.#storage),
        isNewBest: false,
        tally,
        cheated,
      };
    }
  }
}

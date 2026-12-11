import {
  chord,
  createGame,
  forfeit,
  isActive,
  reveal,
  toggleFlag,
  toView,
} from '../core/game';
import { borderTiles } from '../core/policy/safest';
import type { SolverResult } from '../core/solver';
import { CLOSED } from '../core/types';
import type {
  BoardConfig,
  BoardView,
  GameState,
  StartRule,
  TileIndex,
} from '../core/types';
import {
  DEFAULT_ASSIST,
  higherAssist,
  loadAssist,
  saveAssist,
  showsFigures,
  timeKey,
} from './assist';
import type { AssistLevel } from './assist';
import {
  getBestTime,
  recordTime,
  clearBestTimes,
  resetBestTime,
} from './bestTimes';
import { browserStorage } from './storage';
import type { StorageLike } from './storage';
import { DEFAULT_MODE, loadBoard, saveBoard } from './board';
import { clampConfig, modeOf, presetConfig } from './modes';
import type { BoardMode } from './modes';
import type { PresetId } from '../core/boards';
import {
  clearResults,
  getTally,
  NO_GAMES,
  recordResult,
  resetTally,
} from './results';
import type { Tally } from './results';
import { DEFAULT_SAFETY, loadSafety, saveSafety, toSafety } from './safety';
import { DEFAULT_START, loadStart, saveStart } from './start';
import { DEFAULT_THEME, loadTheme, saveTheme } from './theme';
import type { Theme } from './theme';
import { createSolverClient } from './solverClient';
import type { SolverClient } from './solverClient';
import { formatTime, TIME_LIMIT_MS } from './time';
import { verdictOf } from './verdict';
import type { Verdict } from './verdict';

export interface Outcome {
  readonly status: 'won' | 'lost';
  /** How long the game took. */
  readonly timeMs: number;
  /**
   * The most solver help that was on at any point of the game. Best times
   * and games won are kept per board, per rule of the first click, per level
   * and per `hinted`, and the game counts under this level.
   */
  readonly assist: AssistLevel;
  /** Whether a hint was shown at any point of the game. */
  readonly hinted: boolean;
  /**
   * How many times a hint was shown during the game. For the result only:
   * it is not stored, and records know only `hinted`.
   */
  readonly hints: number;
  /**
   * Best time for this board at that level, with hints or without as this
   * game was, this game included; `null` if there is none.
   */
  readonly bestMs: number | null;
  readonly isNewBest: boolean;
  /**
   * The games won and lost on this board at that level, with hints or
   * without as this game was, this game included unless it was `cheated`.
   */
  readonly tally: Tally;
  /**
   * Whether the player had the solver play during the game (`autoMove`).
   * Such a game counts for nothing: no time is kept, and it is neither won
   * nor lost in the count.
   */
  readonly cheated: boolean;
  /**
   * What the solver makes of the move that opened the mine (`verdict.ts`):
   * whether a better tile was there. `'pending'` while the position before
   * that move is still being solved, which it is when the move was made
   * before the solver had answered. `null` when there is nothing to say: the
   * game was won or ran out of time, or the solver could not count the
   * position.
   */
  readonly verdict: Verdict | 'pending' | null;
}

/** The move that ended a game: the position it was made in. */
interface LastMove {
  readonly view: BoardView;
  /** The tile the hint was showing then, if any. */
  readonly hint: TileIndex | null;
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
  /**
   * What the first click is protected from. Defaults to the rule remembered
   * in storage.
   */
  start?: StartRule;
  solverClient?: SolverClient;
  clock?: Clock;
  /** Where best times and the player's settings are kept; `null` keeps nothing. */
  storage?: StorageLike | null;
  /** Builds each new game. Defaults to a randomly seeded `createGame`. */
  createGame?: (config: BoardConfig, start: StartRule) => GameState;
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
   * asked for (a level that shows no risk, or safety at 100), when a tile is
   * proven safe, and when it could not be worked out. Arrives with `solver`,
   * in one answer. It may be left from a level that showed the risk: what
   * the tiles show goes by `weighs`.
   */
  progress: Float64Array | null = $state.raw(null);
  /** True while a solve is in flight. */
  solving = $state(false);
  elapsedMs = $state(0);
  /** A tile suggested by `requestHint` or `autoMove`, until the next move. */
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
   * in the figures on the tiles and in hints, at the one level that weighs
   * the two as the player says (`full`). Set with `setSafety`.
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
   * What the first click of a game is protected from: a mine under it, or a
   * mine under it or next to it (`start.ts`). It is the rule of the game in
   * play too, since `setStart` starts a new one. Games under each rule have
   * best times and a count of their own.
   */
  start: StartRule = $state(DEFAULT_START);
  /**
   * How many times a hint has been shown in the current game: every asking
   * that lit a tile, asking again in the same position included, and the
   * hints `autoMove` asks for. It is for the game's result and is not stored.
   */
  hints = $state(0);
  /**
   * Whether a hint has been shown in the current game. Games with a hint
   * have best times and a count of their own.
   */
  readonly hinted = $derived.by(() => this.hints > 0);
  /**
   * Whether the player has had the solver play in the current game
   * (`autoMove`). Such a game counts for nothing.
   */
  cheated = $state(false);

  // `$derived.by` throughout: these read `game`, which the constructor sets.
  readonly view = $derived.by(() => toView(this.game));
  readonly config = $derived.by(() => this.game.config);
  readonly status = $derived.by(() => this.game.status);
  /** Whether the game is still on: not yet won or lost. */
  readonly active = $derived.by(() => isActive(this.game.status));
  /** Mines minus flags; negative when the player has over-flagged. */
  readonly minesRemaining = $derived.by(
    () => this.game.config.mines - this.game.flagCount,
  );
  readonly timeText = $derived.by(() => formatTime(this.elapsedMs));
  /**
   * Whether the figures on the tiles are the chance of a mine weighed
   * against progress, and not that chance alone: at full help, with some
   * weight on progress. It is also when a solve asks for the progress
   * chances: they cost many solves, so they are not worked out for nothing.
   */
  readonly weighs = $derived.by(
    () => this.assist === 'full' && this.safety < 100,
  );

  readonly #client: SolverClient;
  readonly #clock: Clock;
  readonly #storage: StorageLike | null;
  readonly #createGame: (config: BoardConfig, start: StartRule) => GameState;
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

  // Stryker disable next-line BlockStatement: emptying the body wraps it in a block, and `$state.raw` has to stay at the top level of the constructor
  constructor(options: SessionOptions = {}) {
    this.#client = options.solverClient ?? createSolverClient();
    this.#clock = options.clock ?? systemClock;
    this.#storage =
      options.storage === undefined ? browserStorage() : options.storage;
    this.#createGame =
      options.createGame ??
      ((config, start) => createGame(config, freshSeed(), start));
    this.#random = options.random ?? Math.random;
    this.assist = options.assist ?? loadAssist(this.#storage);
    this.assistUsed = this.assist;
    this.safety =
      options.safety === undefined
        ? loadSafety(this.#storage)
        : toSafety(options.safety);
    this.theme = options.theme ?? loadTheme(this.#storage);
    this.start = options.start ?? loadStart(this.#storage);
    this.#landscape = options.landscape ?? windowIsLandscape;
    const board =
      options.config === undefined
        ? loadBoard(this.#storage, this.#landscape(), this.start)
        : { mode: modeOf(options.config), config: options.config };
    this.mode = board.mode;
    this.game = $state.raw(this.#createGame(board.config, this.start));
  }

  /** Starts over, on the same board unless another is given. */
  newGame(config: BoardConfig = this.game.config): void {
    this.#stopTimer();
    this.#abandonSolve();
    this.game = this.#createGame(config, this.start);
    this.solver = null;
    this.progress = null;
    this.#progressAsked = false;
    this.elapsedMs = 0;
    this.#dropHint();
    this.outcome = null;
    this.assistUsed = this.assist;
    this.hints = 0;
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
    this.newGame(clampConfig(config, this.start));
    this.#saveBoard();
  }

  /**
   * Changes what the first click is protected from, remembers the choice and
   * starts a new game: the rule is the board's, as its size is, and the game
   * in play had its mines placed (or its limits set) by the other one. A
   * custom board is forced into the limits of the new rule, which leaves
   * room for fewer mines when it keeps an area clear.
   */
  setStart(start: StartRule): void {
    if (start === this.start) return;
    this.start = start;
    saveStart(start, this.#storage);
    this.newGame(clampConfig(this.game.config, start));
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
    const changed = level !== this.assist;
    this.assist = level;
    saveAssist(level, this.#storage);
    const { status } = this.game;
    if (status === 'ready' && !this.hinted) {
      // Nothing has been shown yet. Once a hint has, the level it was shown
      // at stands, or a game with a hint could count as one with help off.
      this.assistUsed = level;
    } else if (this.active) {
      this.assistUsed = higherAssist(this.assistUsed, level);
      // A mine proven for an earlier position is still a mine.
      if (showsFigures(level) && this.solver !== null) {
        this.#flagProvenMines(this.solver);
      }
    }
    // Each level has a rule of its own for hints, and off has none: a hint
    // that is showing was chosen by the rule of the level left.
    if (changed) this.#dropHint();
    this.#askForProgress();
  }

  /**
   * Changes how much being safe counts against progress, in percent, and
   * remembers the choice. At full help the figures on the tiles follow at
   * once, and so does the next hint; the other levels do not go by it.
   */
  setSafety(percent: number): void {
    const safety = toSafety(percent);
    if (safety === this.safety) return;
    this.safety = safety;
    saveSafety(safety, this.#storage);
    // A hint that is showing was chosen by the old weight, where hints go
    // by the player's weight at all.
    if (this.assist === 'full') this.#dropHint();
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
   * The solver's next move, made for the player (the `0` key). Called again
   * and again it plays the whole game:
   *
   * - while the solver has proven closed tiles safe, it opens them all, as
   *   one move;
   * - otherwise, with a hint showing, it opens the hinted tile, which may be
   *   a mine;
   * - otherwise it asks for a hint, as `requestHint` does, and the next call
   *   opens it.
   *
   * A game it was called in is marked (`cheated`) and counts for nothing,
   * whatever it found to do. A flagged tile stays closed, as it does under a
   * click. With solver help off it does nothing, and marks nothing.
   *
   * The safe tiles are those of `solver`, which may describe the position
   * before the last move; a tile proven safe then is safe still. When that
   * answer has nothing left to open and the next is on its way, a hint is
   * asked for all the same: it is worked out for the position as it is, and
   * is a safe tile if there is one.
   */
  autoMove(): void {
    if (!this.active) return;
    if (this.assist === 'off') return;
    this.cheated = true;
    const cells = this.view.cells;
    let game = this.game;
    for (const tile of this.solver?.safe ?? []) {
      if (cells[tile] === CLOSED) game = reveal(game, tile);
    }
    // A hinted tile that was flagged since stays closed; another is picked.
    if (
      game === this.game &&
      this.hint !== null &&
      cells[this.hint] === CLOSED
    ) {
      game = reveal(game, this.hint);
    }
    if (game === this.game) this.requestHint();
    else this.#move(game);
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
   * and otherwise by the rule of the level of help that is on, a random one
   * of equals:
   *
   * - where the tiles show the chance of a mine (`chances`), a least likely
   *   mine, and of those one most likely to prove another tile safe
   *   (`chanceHintTiles`). Nothing is weighed against the chance of a mine;
   * - where they show the risk (`full`), the tile that is best by its chance
   *   of being safe and its chance of proving another tile safe, weighed by
   *   `safety`, and near the end of a game the tile that wins most often
   *   with the best play after it. Either may be a tile that is not a least
   *   likely mine (`hintTiles` has the rule in full);
   * - where they show nothing (`hints`), the same at the weight that wins
   *   the most games, whatever the player's own is.
   *
   * Before the first move it is a corner. With solver help off there are no
   * hints.
   *
   * Before the first move the hint is set at once. After it the worker names
   * the tiles, so `hint` is set a moment later; asking again in the same
   * position picks again among the same tiles without asking the worker.
   */
  requestHint(): void {
    if (!this.active) return;
    if (this.assist === 'off') return;
    if (this.game.status === 'ready') {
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
    void this.#client.hint(this.view, this.#hintSafety()).then((tiles) => {
      if (position !== this.#hintPosition) return;
      this.#hintAsked = false;
      // `null`: the worker failed. The next request asks again.
      if (tiles === null) return;
      this.#hintTiles = tiles;
      this.#pickHint(tiles);
    });
  }

  /**
   * Forgets the best time the finished game was measured against: that of
   * its board, its rule of the first click, its level of help, and games
   * with hints or without as it was. The current game's, if none has
   * finished.
   */
  resetBestTime(): void {
    resetBestTime(this.#recordKey(), this.#storage);
    this.#patchOutcome({ bestMs: null, isNewBest: false });
  }

  /**
   * Forgets the games won and lost that the finished game was counted with
   * (the same board, rule of the first click, level of help and use of
   * hints), that game included.
   */
  resetTally(): void {
    resetTally(this.#recordKey(), this.#storage);
    this.#patchOutcome({ tally: NO_GAMES });
  }

  /**
   * Forgets every record: all best times and all games won and lost, of
   * every board, rule of the first click, level of help and use of hints.
   * The settings stay, and so does the game in play.
   */
  resetRecords(): void {
    clearBestTimes(this.#storage);
    clearResults(this.#storage);
    this.#patchOutcome({ bestMs: null, isNewBest: false, tally: NO_GAMES });
  }

  /**
   * The weight of safety a hint goes by at the level that is on, in percent;
   * `null` where it goes by the chance of a mine alone.
   */
  #hintSafety(): number | null {
    if (this.assist === 'chances') return null;
    return this.assist === 'full' ? this.safety : DEFAULT_SAFETY;
  }

  /** Changes the result that is showing, if one is. */
  #patchOutcome(change: Partial<Outcome>): void {
    if (this.outcome !== null) this.outcome = { ...this.outcome, ...change };
  }

  /** What the finished game is kept under, or else the game in play. */
  #recordKey(): string {
    return timeKey(
      this.game.config,
      this.outcome?.assist ?? this.assistUsed,
      this.outcome?.hinted ?? this.hinted,
      this.start,
    );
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
    const last: LastMove = { view: this.view, hint: this.hint };
    this.game = next;
    this.#dropHint();
    if (first) this.#startTimer();
    if (next.status === 'playing') this.#requestSolve();
    else this.#finish(last);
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
    this.#progressAsked = this.weighs;
    void this.#client.solve(this.view, this.#progressAsked).then((solved) => {
      // `null` means overtaken or cancelled; so does an old generation.
      if (solved === null || generation !== this.#generation) return;
      this.solving = false;
      this.#answered = true;
      this.solver = solved.result;
      this.progress = solved.progress;
      if (!again && showsFigures(this.assist)) {
        this.#flagProvenMines(solved.result);
      }
    });
  }

  /**
   * Solves the position again when its progress chances have become wanted
   * since it was solved: full help was switched on, or safety moved off 100.
   */
  #askForProgress(): void {
    if (this.game.status !== 'playing') return;
    if (this.#progressAsked || !this.weighs) return;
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
    if (this.hint !== null) this.hints++;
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

  /** `last`: the move that ended the game, unless the clock did. */
  #finish(last?: LastMove): void {
    const timeMs = this.#elapsed();
    // Asked before the solve in flight is given up: whether the answer on
    // hand is that of the position the last move was made in.
    const solved = this.#answered && !this.solving;
    this.#stopTimer();
    this.#abandonSolve();
    this.elapsedMs = timeMs;
    this.#dropHint();

    const assist = this.assistUsed;
    const { hinted, hints, cheated } = this;
    // No result yet, so this is the key of the game that has just ended.
    const key = this.#recordKey();
    const won = this.game.status === 'won';
    // A game the solver played in is neither won nor lost: the count and the
    // best time it is shown beside are those of the games played by hand.
    const tally = cheated
      ? getTally(key, this.#storage)
      : recordResult(key, won, this.#storage);
    const { best, isNewBest } =
      won && !cheated
        ? recordTime(key, timeMs, this.#storage)
        : { best: getBestTime(key, this.#storage), isNewBest: false };
    this.outcome = {
      status: won ? 'won' : 'lost',
      timeMs,
      assist,
      hinted,
      hints,
      bestMs: best,
      isNewBest,
      tally,
      cheated,
      verdict: this.#judge(last, solved),
    };
  }

  /**
   * The verdict on the move that lost the game. It goes by what the board
   * showed when the move was made: the risk where the figures were weighed,
   * otherwise the chance of a mine. `solved` says whether the solver's
   * answer on hand is that of the position; if not, the position is solved
   * once more, and the verdict is put into the result when the answer comes.
   */
  #judge(last: LastMove | undefined, solved: boolean): Outcome['verdict'] {
    const tile = this.game.exploded;
    if (last === undefined || tile === null) return null;
    const hinted = last.hint === tile;
    const { weighs, safety } = this;
    if (solved && this.solver !== null) {
      const progress = weighs ? this.progress : null;
      return verdictOf(this.solver, progress, safety, tile, hinted);
    }
    // A new game gives this solve up, as it does any other.
    const generation = this.#generation;
    void this.#client.solve(last.view, weighs).then((answer) => {
      if (generation !== this.#generation) return;
      this.#patchOutcome({
        verdict:
          answer === null
            ? null
            : verdictOf(answer.result, answer.progress, safety, tile, hinted),
      });
    });
    return 'pending';
  }
}

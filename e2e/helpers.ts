import { test as base, expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { neighbours } from '../src/core/board';
import { createGame, reveal, toView } from '../src/core/game';
import { solve } from '../src/core/solver';
import type { SolverResult } from '../src/core/solver';
import { CLOSED, FLAGGED, MINE } from '../src/core/types';
import type { BoardConfig, GameState, TileIndex } from '../src/core/types';

/** `test`, failing any test during which the page logged or threw an error. */
export const test = base.extend<{ failOnPageErrors: void }>({
  failOnPageErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(String(error)));
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
      });
      await use();
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

export const EASY: BoardConfig = { rows: 9, cols: 9, mines: 10 };
/** The tile every test opens first: the middle of the easy board. */
export const FIRST: TileIndex = 40;

export const ASSIST_STORAGE_KEY = 'websweeper:assist:v1';
export const SAFETY_STORAGE_KEY = 'websweeper:safety:v1';
export const BEST_TIMES_STORAGE_KEY = 'websweeper:bestTimes:v1';

export type Assist = 'off' | 'shading' | 'percentages' | 'auto-flag';

/** The engine's own account of a seeded game after its first click. */
export function opened(seed: number, config = EASY, first = FIRST): GameState {
  return reveal(createGame(config, seed), first);
}

/**
 * The first seed whose easy game, opened in the middle, is still in play and
 * satisfies `wanted`. Searching instead of hard-coding a number keeps the
 * tests meaningful if the mine placement ever changes.
 */
export function findSeed(
  wanted: (game: GameState, solver: SolverResult) => boolean,
): number {
  for (let seed = 1; seed < 5000; seed++) {
    const game = opened(seed);
    if (game.status !== 'playing') continue;
    if (wanted(game, solve(toView(game)))) return seed;
  }
  throw new Error('no seed gives the position this test needs');
}

/** A seed whose opening leaves some tiles proven mines and some uncertain. */
export const SEED = findSeed((game, solver) => {
  const uncertain = solver.probabilities.filter((p) => p > 0 && p < 1).length;
  return solver.status === 'ok' && solver.mines.length >= 2 && uncertain >= 5;
});

/**
 * A seed whose opening proves no tile safe, so that the next move is a guess
 * and progress has something to say.
 */
export const GUESS_SEED = findSeed((game, solver) => {
  const uncertain = solver.probabilities.filter((p) => p > 0 && p < 1).length;
  return solver.status === 'ok' && solver.safe.length === 0 && uncertain >= 5;
});

/** A seed whose opening proves some tiles safe and leaves a game to play. */
export const SAFE_SEED = findSeed((_, solver) => solver.safe.length >= 2);

/** What the top bar and the result say of a game the solver opened tiles in. */
export const TIME_NOT_KEPT = 'Time not kept: the solver opened tiles for you';

export function minesOf(game: GameState): TileIndex[] {
  return [...game.mineMask.keys()].filter((at) => game.mineMask[at] === 1);
}

export function closedSafeTiles(game: GameState): TileIndex[] {
  const cells = toView(game).cells;
  return [...cells.keys()].filter(
    (at) => cells[at] === CLOSED && game.mineMask[at] === 0,
  );
}

/** An open number with at least one closed neighbour that is not a mine. */
export function chordable(game: GameState): TileIndex {
  const cells = toView(game).cells;
  const found = [...cells.keys()].find(
    (at) =>
      cells[at]! > 0 &&
      neighbours(game.config, at).some(
        (near) => cells[near] === CLOSED && game.mineMask[near] === 0,
      ),
  );
  if (found === undefined) throw new Error('no number worth chording');
  return found;
}

/**
 * Opens the app with every new game using `seed`, and with the given level
 * of solver help and weight of safety remembered from an earlier visit.
 */
export async function start(
  page: Page,
  {
    seed = SEED,
    assist,
    safety,
  }: { seed?: number; assist?: Assist; safety?: number } = {},
): Promise<void> {
  await page.addInitScript(
    (init) => {
      // The app seeds each game from here.
      Crypto.prototype.getRandomValues = function <T extends ArrayBufferView>(
        array: T,
      ): T {
        new Uint32Array(array.buffer).fill(init.seed);
        return array;
      };
      // Only on the first load, so that a reload keeps what the page stored.
      if (
        init.assist !== undefined &&
        localStorage.getItem(init.key) === null
      ) {
        localStorage.setItem(init.key, init.assist);
      }
      if (
        init.safety !== undefined &&
        localStorage.getItem(init.safetyKey) === null
      ) {
        localStorage.setItem(init.safetyKey, String(init.safety));
      }
    },
    {
      seed,
      assist,
      key: ASSIST_STORAGE_KEY,
      safety,
      safetyKey: SAFETY_STORAGE_KEY,
    },
  );
  await page.goto('./');
  await expect(tiles(page)).toHaveCount(EASY.rows * EASY.cols);
}

export function tiles(page: Page): Locator {
  return page.locator('[data-index]');
}

export function tile(page: Page, index: TileIndex): Locator {
  return page.locator(`[data-index="${index}"]`);
}

/** What each tile's accessible name says about its state. */
function stateOf(cell: number): string {
  if (cell === FLAGGED) return 'flagged';
  if (cell === MINE) return 'mine';
  if (cell === CLOSED) return 'closed';
  return cell === 0 ? 'open, empty' : `open, ${cell}`;
}

/** Waits until the board on the page shows exactly what the engine says. */
export async function expectBoard(page: Page, game: GameState): Promise<void> {
  const expected = [...toView(game).cells].map(stateOf);
  await expect
    .poll(async () => {
      const labels = await tiles(page).evaluateAll((elements) =>
        elements.map((element) => element.getAttribute('aria-label') ?? ''),
      );
      // "Row 1, column 2, closed, 37% mine" → "closed", and so for
      // "closed, risk 37%".
      return labels.map((label) =>
        label
          .replace(/^Row \d+, column \d+, /, '')
          .replace(/, (\d+% mine|risk \d+%)$/, ''),
      );
    })
    .toEqual(expected);
}

/** The tiles the page shows as flagged. */
export async function flagged(page: Page): Promise<TileIndex[]> {
  return page
    .locator('[data-index][aria-label$=", flagged"]')
    .evaluateAll((elements) =>
      elements.map((element) => Number((element as HTMLElement).dataset.index)),
    );
}

export function modePanel(page: Page): Locator {
  return page.locator('#modes');
}

/** Opens the mode panel the way a mouse does: by moving onto the navbar. */
export async function hoverPanelOpen(page: Page): Promise<void> {
  await page.getByRole('navigation').hover({ position: { x: 5, y: 5 } });
  await expect(modePanel(page)).toBeVisible();
}

/** Moves the mouse off the navbar, which closes the panel over the board. */
export async function leavePanel(page: Page): Promise<void> {
  const size = page.viewportSize()!;
  await page.mouse.move(size.width / 2, size.height - 2);
  await expect(modePanel(page)).toBeHidden();
}

/** Picks a level of solver help in the mode panel, with the mouse. */
export async function chooseAssist(page: Page, label: string): Promise<void> {
  await hoverPanelOpen(page);
  const button = modePanel(page).getByRole('button', { name: label });
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await leavePanel(page);
}

/** The slider that weighs safety against progress, in the mode panel. */
export function safetySlider(page: Page): Locator {
  return modePanel(page).locator('#safetyRange');
}

/** Sets how much safety counts, in percent, with the slider. */
export async function setSafety(page: Page, safety: number): Promise<void> {
  await hoverPanelOpen(page);
  // The slider's own value is the share of progress.
  await safetySlider(page).fill(String(100 - safety));
  await expect(modePanel(page).getByText(`Safety ${safety}%`)).toBeVisible();
  await leavePanel(page);
}

/**
 * Finishes a game by opening every safe tile, following the engine's account
 * of it. Returns the engine's final state.
 */
export async function win(page: Page, game: GameState): Promise<GameState> {
  let state = game;
  while (state.status === 'playing') {
    const next = closedSafeTiles(state)[0]!;
    await tile(page, next).click();
    state = reveal(state, next);
  }
  return state;
}

export function resultModal(page: Page): Locator {
  return page.getByRole('dialog');
}

export async function storedBestTimes(
  page: Page,
): Promise<Record<string, number>> {
  return page.evaluate(
    (key) =>
      JSON.parse(localStorage.getItem(key) ?? '{}') as Record<string, number>,
    BEST_TIMES_STORAGE_KEY,
  );
}

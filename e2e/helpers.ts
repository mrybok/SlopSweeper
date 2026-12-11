import { test as base, expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { PRESETS } from '../src/core/boards';
import { neighbours } from '../src/core/board';
import { createGame, reveal, toggleFlag, toView } from '../src/core/game';
import { needsGuess, solve } from '../src/core/solver';
import type { SolverResult } from '../src/core/solver';
import { CLOSED, FLAGGED, MINE } from '../src/core/types';
import type {
  BoardConfig,
  GameState,
  StartRule,
  TileIndex,
} from '../src/core/types';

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

export const EASY: BoardConfig = PRESETS.easy;
/** The tile every test opens first: the middle of the easy board. */
export const FIRST: TileIndex = 40;

// The keys are written out here because nothing outside `src/core/` may be
// imported. That makes these tests the ones that hold the literal strings: a
// renamed key would lose a player's settings and records.
export const ASSIST_STORAGE_KEY = 'websweeper:assist:v1';
const SAFETY_STORAGE_KEY = 'websweeper:safety:v1';
const START_STORAGE_KEY = 'websweeper:start:v1';
export const BEST_TIMES_STORAGE_KEY = 'websweeper:bestTimes:v1';
export const RESULTS_STORAGE_KEY = 'websweeper:results:v1';

export type Assist = 'off' | 'hints' | 'chances' | 'full';

/**
 * The engine's own account of a seeded game after its first click, which is
 * protected from a mine under it unless `rule` says from more.
 */
export function opened(
  seed: number,
  config = EASY,
  first = FIRST,
  rule: StartRule = 'tile',
): GameState {
  return reveal(createGame(config, seed, rule), first);
}

/**
 * A game as the page shows it with full solver help, which is what a fresh
 * visit has: the tiles the solver proves to be mines are flagged. Mines
 * flagged for an earlier position of the game are proven still.
 */
export function autoFlagged(game: GameState): GameState {
  let shown = game;
  for (const mine of solve(toView(game)).mines) shown = toggleFlag(shown, mine);
  return shown;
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
export const SEED = findSeed((_game, solver) => {
  const uncertain = solver.probabilities.filter((p) => p > 0 && p < 1).length;
  return solver.status === 'ok' && solver.mines.length >= 2 && uncertain >= 5;
});

/**
 * A seed whose opening proves no tile safe, so that the next move is a guess
 * and progress has something to say.
 */
export const GUESS_SEED = findSeed((_game, solver) => {
  const uncertain = solver.probabilities.filter((p) => p > 0 && p < 1).length;
  return needsGuess(solver) && uncertain >= 5;
});

/** A seed whose opening proves some tiles safe and leaves a game to play. */
export const SAFE_SEED = findSeed((_, solver) => solver.safe.length >= 2);

/** What the top bar and the result say of a game the solver played in. */
export const NOT_COUNTED = 'Not counted: the solver played for you';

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
 * of solver help, weight of safety and rule of the first click remembered
 * from an earlier visit.
 */
export async function start(
  page: Page,
  {
    seed = SEED,
    assist,
    safety,
    rule,
  }: {
    seed?: number;
    assist?: Assist;
    safety?: number;
    rule?: StartRule;
  } = {},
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
      if (
        init.rule !== undefined &&
        localStorage.getItem(init.ruleKey) === null
      ) {
        localStorage.setItem(init.ruleKey, init.rule);
      }
    },
    {
      seed,
      assist,
      key: ASSIST_STORAGE_KEY,
      safety,
      safetyKey: SAFETY_STORAGE_KEY,
      rule,
      ruleKey: START_STORAGE_KEY,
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

/**
 * Waits until the board shows these figures. `figures` has, by tile, the
 * figure the tile stands for, or `null` for a tile that shows none. Closed
 * tiles side by side with one figure are drawn as one slab that shows it
 * once: of such a group exactly one tile has the figure as its text, and a
 * tile with no equal beside it has its own.
 */
export async function expectFigures(
  page: Page,
  figures: ReadonlyMap<TileIndex, number | null>,
  config = EASY,
): Promise<void> {
  // The groups, worked out here: tiles that touch along a side and stand for
  // the same figure.
  const groups: TileIndex[][] = [];
  const seen = new Set<TileIndex>();
  for (const [first, figure] of figures) {
    if (figure === null || seen.has(first)) continue;
    const members = [first];
    seen.add(first);
    for (const member of members) {
      const row = Math.floor(member / config.cols);
      const col = member % config.cols;
      const beside = [
        row > 0 ? member - config.cols : -1,
        col < config.cols - 1 ? member + 1 : -1,
        row < config.rows - 1 ? member + config.cols : -1,
        col > 0 ? member - 1 : -1,
      ];
      for (const other of beside) {
        if (!seen.has(other) && figures.get(other) === figure) {
          seen.add(other);
          members.push(other);
        }
      }
    }
    groups.push(members);
  }

  await expect
    .poll(async () => {
      const texts = await tiles(page).evaluateAll((elements) =>
        elements.map((element) => element.textContent.trim()),
      );
      const wrong: string[] = [];
      for (const [index, figure] of figures) {
        if (figure === null && texts[index] !== '') {
          wrong.push(`tile ${index} shows "${texts[index]}", not nothing`);
        }
      }
      for (const members of groups) {
        const figure = String(figures.get(members[0]!));
        const shown = members.filter((member) => texts[member] !== '');
        if (shown.length !== 1 || texts[shown[0]!] !== figure) {
          wrong.push(
            `tiles ${members.join(', ')} show ${JSON.stringify(
              members.map((member) => texts[member]),
            )}, not "${figure}" once`,
          );
        }
      }
      return wrong;
    })
    .toEqual([]);
}

/** The panel of settings: the board, solver help and the theme. */
export function settingsPanel(page: Page): Locator {
  return page.locator('#settings');
}

/** Opens the settings panel with its button, unless it is open already. */
export async function openPanel(page: Page): Promise<void> {
  const panel = settingsPanel(page);
  if (await panel.isHidden()) {
    await page.getByRole('button', { name: 'Settings' }).click();
  }
  await expect(panel).toBeVisible();
}

/** Closes the settings panel, which lies over a corner of the board. */
export async function closePanel(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await expect(settingsPanel(page)).toBeHidden();
}

/** Picks a level of solver help in the settings panel. */
export async function chooseAssist(page: Page, label: string): Promise<void> {
  await openPanel(page);
  const button = settingsPanel(page).getByRole('button', { name: label });
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await closePanel(page);
}

/**
 * The slider that weighs safety against progress, in the settings panel. It
 * is there only at the level of solver help that shows the risk ("Scores").
 */
export function safetySlider(page: Page): Locator {
  return settingsPanel(page).locator('#safetyRange');
}

/** Sets how much safety counts, in percent, with the slider. */
export async function setSafety(page: Page, safety: number): Promise<void> {
  await openPanel(page);
  // The slider's own value is the share of progress.
  await safetySlider(page).fill(String(100 - safety));
  await expect(
    settingsPanel(page).getByText(`Safety ${safety}%`),
  ).toBeVisible();
  await closePanel(page);
}

/** Selects the tile a hint points at, while one is showing. */
export const HINTED = '[data-index].hint';

/**
 * What a closed tile with this risk is shaded by: the number its `--risk`
 * holds, from which the styles make the colour.
 */
export function shadeOf(risk: number): string {
  return String(Math.round(risk * 1000) / 1000);
}

/** The shade of every closed tile, by index; nothing for one with none. */
export async function shades(page: Page): Promise<Record<number, string>> {
  return page
    .locator('[data-index][aria-label*=", closed"]')
    .evaluateAll((elements) =>
      Object.fromEntries(
        elements.map((element) => [
          Number((element as HTMLElement).dataset.index),
          (element as HTMLElement).style.getPropertyValue('--risk'),
        ]),
      ),
    );
}

/**
 * How far the text of an element stands out from the element's own ground:
 * the contrast WCAG measures, from 1 (none) to 21.
 */
export async function contrastOf(locator: Locator): Promise<number> {
  return locator.evaluate((element) => {
    // A canvas turns any colour the browser can compute into sRGB bytes.
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    const luminance = (colour: string): number => {
      context.fillStyle = colour;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data].map(
        (byte) => {
          const c = byte / 255;
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        },
      );
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const style = getComputedStyle(element);
    const [low, high] = [
      luminance(style.backgroundColor),
      luminance(style.color),
    ].toSorted((a, b) => a - b);
    return (high! + 0.05) / (low! + 0.05);
  });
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

/** The games won and lost that the page has kept, by what they count under. */
export async function storedResults(
  page: Page,
): Promise<Record<string, { won: number; lost: number }>> {
  return page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) ?? '{}'),
    RESULTS_STORAGE_KEY,
  );
}

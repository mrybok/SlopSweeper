import type { Page } from '@playwright/test';
import { neighbours } from '../src/core/board';
import {
  chord,
  createGame,
  reveal,
  toggleFlag,
  toView,
} from '../src/core/game';
import { hintTiles } from '../src/core/policy/hint';
import { solve } from '../src/core/solver';
import {
  autoFlagged,
  chordable,
  EASY,
  expect,
  expectBoard,
  FIRST,
  GUESS_SEED,
  HINTED,
  minesOf,
  NOT_COUNTED,
  opened,
  openPanel,
  resultModal,
  SAFE_SEED,
  safetySlider,
  SEED,
  start,
  storedBestTimes,
  storedResults,
  test,
  tile,
  win,
} from './helpers';

async function press(page: Page, ...keys: string[]): Promise<void> {
  for (const key of keys) await page.keyboard.press(key);
}

/** Walks the keyboard to a tile of the easy board, from the top left. */
async function walkTo(page: Page, index: number): Promise<void> {
  await press(page, 'u');
  for (let row = 0; row < Math.floor(index / EASY.cols); row++) {
    await press(page, 'ArrowDown');
  }
  for (let col = 0; col < index % EASY.cols; col++) {
    await press(page, 'ArrowRight');
  }
  await expect(tile(page, index)).toBeFocused();
}

test.describe('moving with the keyboard', () => {
  test('the arrows start at the top left, move one tile and stop at the edges', async ({
    page,
  }) => {
    await start(page);
    // The first arrow shows where the keyboard is.
    await press(page, 'ArrowRight');
    await expect(tile(page, 0)).toBeFocused();

    await press(page, 'ArrowRight');
    await expect(tile(page, 1)).toBeFocused();
    await press(page, 'ArrowDown');
    await expect(tile(page, 10)).toBeFocused();
    await press(page, 'ArrowLeft');
    await expect(tile(page, 9)).toBeFocused();
    await press(page, 'ArrowLeft');
    await expect(tile(page, 9)).toBeFocused();
    await press(page, 'ArrowUp');
    await expect(tile(page, 0)).toBeFocused();
    await press(page, 'ArrowUp');
    await expect(tile(page, 0)).toBeFocused();
  });

  test('Home, End, Page Up and Page Down go to the ends of the row and the column', async ({
    page,
  }) => {
    await start(page);
    await tile(page, 40).focus();
    await press(page, 'End');
    await expect(tile(page, 44)).toBeFocused();
    await press(page, 'Home');
    await expect(tile(page, 36)).toBeFocused();
    await press(page, 'ArrowRight', 'ArrowRight', 'PageUp');
    await expect(tile(page, 2)).toBeFocused();
    await press(page, 'PageDown');
    await expect(tile(page, 74)).toBeFocused();
  });

  test('U, I, J and K go to the corners, from anywhere', async ({ page }) => {
    await start(page);
    // Nothing has the focus yet.
    await press(page, 'k');
    await expect(tile(page, 80)).toBeFocused();
    await press(page, 'u');
    await expect(tile(page, 0)).toBeFocused();
    await press(page, 'i');
    await expect(tile(page, 8)).toBeFocused();
    await press(page, 'j');
    await expect(tile(page, 72)).toBeFocused();
    // With Caps Lock on the letters arrive in upper case.
    await press(page, 'Shift+K');
    await expect(tile(page, 80)).toBeFocused();
  });

  test('the board is one stop for Tab, at the tile the keyboard was on', async ({
    page,
  }) => {
    await start(page);
    await expect(page.locator('[data-index][tabindex="0"]')).toHaveCount(1);
    await walkTo(page, 30);
    await press(page, 'Shift+Tab');
    await expect(page.locator('[data-index]:focus')).toHaveCount(0);
    await press(page, 'Tab');
    await expect(tile(page, 30)).toBeFocused();

    // A tile clicked with the mouse is where the keys go on from.
    await tile(page, FIRST).click();
    await press(page, 'ArrowRight');
    await expect(tile(page, FIRST + 1)).toBeFocused();
  });

  test('keys with Ctrl held, and keys in a slider, are not the board’s', async ({
    page,
  }) => {
    await start(page);
    await press(page, 'u');
    await expect(tile(page, 0)).toBeFocused();
    await press(page, 'Control+k');
    await expect(tile(page, 0)).toBeFocused();

    await openPanel(page);
    await safetySlider(page).focus();
    await expect(safetySlider(page)).toHaveValue('12.5');
    await press(page, 'ArrowRight');
    await expect(safetySlider(page)).toHaveValue('15');
    await press(page, 'End');
    await expect(safetySlider(page)).toHaveValue('100');
    await expect(safetySlider(page)).toBeFocused();
  });
});

test.describe('playing with the keyboard', () => {
  test('Space opens a tile, and on a number the tiles around it', async ({
    page,
  }) => {
    await start(page, { assist: 'off' });
    await walkTo(page, FIRST);
    await press(page, 'Space');
    let game = opened(SEED);
    await expectBoard(page, game);

    const number = chordable(game);
    for (const near of neighbours(EASY, number)) {
      if (game.mineMask[near] !== 1) continue;
      await walkTo(page, near);
      await press(page, 'f');
      game = toggleFlag(game, near);
    }
    await expectBoard(page, game);

    // One click of the mouse on a number still does nothing.
    await tile(page, number).click();
    await expectBoard(page, game);

    await walkTo(page, number);
    await press(page, 'Space');
    const after = chord(game, number);
    expect(after).not.toBe(game);
    await expectBoard(page, after);
  });

  test('0 opens every tile proven safe, and that game is not counted', async ({
    page,
  }) => {
    await start(page, { seed: SAFE_SEED });
    await tile(page, FIRST).click();
    let game = opened(SAFE_SEED);
    // Full help flags the mines it proves, on the page only.
    await expectBoard(page, autoFlagged(game));
    await expect(page.locator('.chance').first()).toBeVisible();
    await expect(page.getByTitle('Time', { exact: true })).toBeVisible();

    await press(page, '0');
    for (const safe of solve(toView(game)).safe) game = reveal(game, safe);
    expect(game).not.toBe(opened(SAFE_SEED));
    await expectBoard(page, autoFlagged(game));
    await expect(page.getByTitle(NOT_COUNTED)).toContainText('😛');
    await expect(page.getByTitle('Time', { exact: true })).toHaveCount(0);

    await win(page, game);
    await expect(resultModal(page)).toContainText('You won');
    await expect(resultModal(page)).toContainText(NOT_COUNTED);
    await expect(resultModal(page)).not.toContainText('New best time');
    // Neither its time nor the win.
    expect(await storedBestTimes(page)).toEqual({});
    expect(await storedResults(page)).toEqual({});

    // The next game is an honest one again.
    await resultModal(page).getByRole('button', { name: 'Play again' }).click();
    await expect(page.getByTitle('Time', { exact: true })).toBeVisible();
    await expect(page.getByTitle(NOT_COUNTED)).toHaveCount(0);
  });

  test('0 shows a hint when no tile is proven safe, and then opens it', async ({
    page,
  }) => {
    // With hints only: no flags, which the engine's account of the game has
    // none of.
    await start(page, { seed: GUESS_SEED, assist: 'hints' });
    await tile(page, FIRST).click();
    const game = opened(GUESS_SEED);
    await expectBoard(page, game);

    await press(page, '0');
    await expect(page.locator(HINTED)).toHaveCount(1);
    const hinted = Number(
      await page.locator(HINTED).getAttribute('data-index'),
    );
    expect(hintTiles(toView(game), solve(toView(game)))).toContain(hinted);
    // Nothing is opened yet, and the game is marked already.
    await expectBoard(page, game);
    await expect(page.getByTitle(NOT_COUNTED)).toContainText('😛');

    // The hinted tile is a guess: the engine says how it turns out.
    await press(page, '0');
    const after = reveal(game, hinted);
    await expectBoard(page, after);
    await expect(page.locator(HINTED)).toHaveCount(0);
    if (after.status === 'lost') {
      await expect(resultModal(page)).toContainText('Game over');
      await expect(resultModal(page)).toContainText(NOT_COUNTED);
    }
    expect(await storedResults(page)).toEqual({});
  });

  test('0 plays a whole game from the first move, and none of it is counted', async ({
    page,
  }) => {
    await start(page);
    await press(page, '0');
    await expect(page.locator(HINTED)).toHaveCount(1);
    // The first hint is a corner.
    expect([0, 8, 72, 80]).toContain(
      Number(await page.locator(HINTED).getAttribute('data-index')),
    );
    await expect(page.getByTitle(NOT_COUNTED)).toContainText('😛');

    // Each press is one step: tiles opened, a hint shown, or the hint opened.
    // A press while the worker is still at it does nothing.
    const modal = resultModal(page);
    for (let presses = 0; presses < 400; presses++) {
      if (await modal.isVisible()) break;
      await press(page, '0');
      await page.waitForTimeout(40);
    }
    await expect(modal).toBeVisible();
    await expect(modal).toContainText(NOT_COUNTED);
    await expect(modal).not.toContainText('New best time');
    expect(await storedBestTimes(page)).toEqual({});
    expect(await storedResults(page)).toEqual({});
  });

  test('0 does nothing with solver help off', async ({ page }) => {
    await start(page, { seed: SAFE_SEED, assist: 'off' });
    await tile(page, FIRST).click();
    await expectBoard(page, opened(SAFE_SEED));
    await press(page, '0');
    await page.waitForTimeout(300);
    await expectBoard(page, opened(SAFE_SEED));
    await expect(page.getByTitle(NOT_COUNTED)).toHaveCount(0);
  });

  test('T goes to the hinted tile', async ({ page }) => {
    await start(page);
    await tile(page, FIRST).click();
    await press(page, 't');
    await expect(tile(page, FIRST)).toBeFocused();

    await press(page, 'Enter');
    await expect(page.locator(HINTED)).toHaveCount(1);
    await press(page, 't');
    await expect(page.locator(HINTED)).toBeFocused();
  });

  test('Shift+N starts a new game, and N alone does not', async ({ page }) => {
    await start(page, { assist: 'off' });
    await walkTo(page, FIRST);
    await press(page, 'Space');
    await expectBoard(page, opened(SEED));

    await press(page, 'n');
    await expectBoard(page, opened(SEED));
    await press(page, 'Shift+N');
    await expectBoard(page, createGame(EASY, SEED));
    await expect(tile(page, FIRST)).toBeFocused();

    // Over a finished game too, where the other keys rest.
    await press(page, 'Space');
    await tile(page, minesOf(opened(SEED))[0]!).click();
    const again = resultModal(page).getByRole('button', { name: 'Play again' });
    await expect(again).toBeFocused();
    await press(page, 'k', 'ArrowDown', '0');
    await expect(again).toBeFocused();
    await press(page, 'Shift+N');
    await expect(resultModal(page)).toHaveCount(0);
    await expectBoard(page, createGame(EASY, SEED));
  });
});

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
  chooseAssist,
  chordable,
  closePanel,
  EASY,
  expect,
  expectBoard,
  FIRST,
  flagged,
  HINTED,
  minesOf,
  opened,
  openPanel,
  resultModal,
  SEED,
  settingsPanel,
  start,
  storedBestTimes,
  storedResults,
  test,
  tile,
  tiles,
  win,
} from './helpers';

const time = (page: Page) => page.getByTitle('Time', { exact: true });
const bombsLeft = (page: Page) => page.getByTitle('Mines left');

test.describe('playing', () => {
  test('the first click opens what the engine says and starts the clock', async ({
    page,
  }) => {
    await start(page, { assist: 'off' });
    await expect(time(page)).toHaveText('00:00');
    await expect(bombsLeft(page)).toHaveText('10');

    await tile(page, FIRST).click();
    await expectBoard(page, opened(SEED));
    await expect(time(page)).toHaveText('00:01', { timeout: 3000 });
  });

  test('a right click flags and unflags, and a flagged tile does not open', async ({
    page,
  }) => {
    await start(page, { assist: 'off' });
    await tile(page, FIRST).click();
    let game = opened(SEED);
    const mine = minesOf(game)[0]!;

    await tile(page, mine).click({ button: 'right' });
    game = toggleFlag(game, mine);
    await expectBoard(page, game);
    await expect(bombsLeft(page)).toHaveText('9');

    // Opening a flagged mine would end the game; it must do nothing.
    await tile(page, mine).click();
    await expectBoard(page, game);
    await expect(resultModal(page)).toHaveCount(0);

    await tile(page, mine).click({ button: 'right' });
    await expectBoard(page, toggleFlag(game, mine));
    await expect(bombsLeft(page)).toHaveText('10');
  });

  test('a double click on a number opens its neighbours once its mines are flagged', async ({
    page,
  }) => {
    await start(page, { assist: 'off' });
    await tile(page, FIRST).click();
    let game = opened(SEED);
    const number = chordable(game);

    // Too few flags: nothing happens.
    await tile(page, number).dblclick();
    await expectBoard(page, game);

    for (const near of neighbours(EASY, number)) {
      if (game.mineMask[near] !== 1) continue;
      await tile(page, near).click({ button: 'right' });
      game = toggleFlag(game, near);
    }
    await tile(page, number).dblclick();
    const after = chord(game, number);
    expect(after).not.toBe(game);
    await expectBoard(page, after);
  });

  test('the keyboard opens with Space and flags with F', async ({ page }) => {
    await start(page, { assist: 'off' });
    await tile(page, FIRST).focus();
    await page.keyboard.press('Space');
    let game = opened(SEED);
    await expectBoard(page, game);

    const mine = minesOf(game)[0]!;
    await tile(page, mine).focus();
    await page.keyboard.press('f');
    game = toggleFlag(game, mine);
    await expectBoard(page, game);
    await page.keyboard.press('F');
    await expectBoard(page, toggleFlag(game, mine));
  });

  test('Enter points at a tile of the hint rule without opening the focused one', async ({
    page,
  }) => {
    await start(page, { assist: 'percentages' });
    await tile(page, FIRST).click();
    const game = opened(SEED);
    await expect(page.locator('.chance').first()).toBeVisible();

    const focused = minesOf(game)[0]!;
    await tile(page, focused).focus();
    await page.keyboard.press('Enter');

    const hinted = page.locator(HINTED);
    await expect(hinted).toHaveCount(1);
    const index = Number(await hinted.getAttribute('data-index'));
    expect(hintTiles(toView(game), solve(toView(game)))).toContain(index);
    // The focused tile is a mine: had Enter pressed it, the game would be over.
    await expectBoard(page, game);
  });
});

test.describe('the end of a game', () => {
  test('opening a mine loses, shows the mines, and Play again starts over', async ({
    page,
  }) => {
    await start(page, { assist: 'off' });
    await tile(page, FIRST).click();
    const game = opened(SEED);
    const mine = minesOf(game)[0]!;

    await tile(page, mine).click();
    await expectBoard(page, reveal(game, mine));
    await expect(page.locator('.tile.exploded')).toHaveAttribute(
      'data-index',
      String(mine),
    );
    const modal = resultModal(page);
    await expect(modal).toContainText('Game over');
    await expect(modal).toContainText('EASY');
    await expect(modal).toContainText('9 × 9');
    // After a loss the solver's figures are gone from the board.
    await expect(page.locator('.chance')).toHaveCount(0);

    const again = modal.getByRole('button', { name: 'Play again' });
    await expect(again).toBeFocused();
    await again.click();
    await expect(modal).toHaveCount(0);
    await expect(
      page.locator('[data-index][aria-label$=", closed"]'),
    ).toHaveCount(81);
    await expect(time(page)).toHaveText('00:00');
  });

  test('the result counts the games won and lost, also between visits', async ({
    page,
  }) => {
    await start(page, { assist: 'off' });
    const game = opened(SEED);
    const modal = resultModal(page);
    const again = modal.getByRole('button', { name: 'Play again' });
    const lose = async () => {
      await tile(page, FIRST).click();
      await tile(page, minesOf(game)[0]!).click();
      await expect(modal).toContainText('Game over');
    };

    await lose();
    await expect(modal).toContainText('0 of 1 · 0%');
    await again.click();
    await tile(page, FIRST).click();
    await win(page, game);
    await expect(modal).toContainText('You won');
    await expect(modal).toContainText('1 of 2 · 50%');
    expect(await storedResults(page)).toEqual({
      '9x9x10:off': { won: 1, lost: 1 },
    });

    // A game left unfinished is not counted, and the count is there on the
    // next visit.
    await again.click();
    await tile(page, FIRST).click();
    await page.reload();
    await lose();
    await expect(modal).toContainText('1 of 3 · 33%');

    // Another level of solver help is counted apart.
    await again.click();
    await chooseAssist(page, 'Shading');
    await lose();
    await expect(modal).toContainText('0 of 1 · 0%');

    // Reset forgets this level's games and leaves the other's.
    const reset = modal.getByRole('button', { name: 'Reset games won' });
    await reset.click();
    await expect(reset).toBeDisabled();
    await expect(modal).not.toContainText('0 of 1');
    expect(await storedResults(page)).toEqual({
      '9x9x10:off': { won: 1, lost: 2 },
    });
  });

  test('a game with a hint is counted apart from a game without', async ({
    page,
  }) => {
    await start(page);
    const game = opened(SEED);
    const modal = resultModal(page);

    await tile(page, FIRST).click();
    await page.keyboard.press('Enter');
    await expect(page.locator(HINTED)).toHaveCount(1);
    await win(page, game);
    await expect(modal).toContainText('You won');
    await expect(modal.getByText('Hints').locator('+ dd')).toHaveText('Used');
    await expect(modal).toContainText('1 of 1 · 100%');
    await expect(modal).toContainText('New best time');

    // The same board without a hint: its first game and its first time.
    await modal.getByRole('button', { name: 'Play again' }).click();
    await tile(page, FIRST).click();
    await win(page, game);
    await expect(modal).toContainText('You won');
    await expect(modal.getByText('Hints').locator('+ dd')).toHaveText(
      'Not used',
    );
    await expect(modal).toContainText('1 of 1 · 100%');
    await expect(modal).toContainText('New best time');
    expect(await storedResults(page)).toEqual({
      '9x9x10': { won: 1, lost: 0 },
      '9x9x10+hint': { won: 1, lost: 0 },
    });
    expect(await storedBestTimes(page)).toEqual({
      '9x9x10': expect.any(Number),
      '9x9x10+hint': expect.any(Number),
    });

    // Reset forgets the games without a hint only.
    await modal.getByRole('button', { name: 'Reset games won' }).click();
    expect(await storedResults(page)).toEqual({
      '9x9x10+hint': { won: 1, lost: 0 },
    });
  });

  test('the result can be put aside to look at the board, and brought back', async ({
    page,
  }) => {
    await start(page, { assist: 'off' });
    await tile(page, FIRST).click();
    const mine = minesOf(opened(SEED))[0]!;
    await tile(page, mine).click();
    const modal = resultModal(page);
    await expect(modal).toContainText('Solver help');

    await modal.getByRole('button', { name: 'View board' }).click();
    // What is left names the result and still starts the next game.
    await expect(modal).toContainText('Game over');
    await expect(modal).not.toContainText('Solver help');
    const again = modal.getByRole('button', { name: 'Play again' });
    await expect(again).toBeFocused();
    // It lies along the bottom edge, clear of the tile that exploded.
    const strip = (await modal.boundingBox())!;
    const viewport = page.viewportSize()!;
    expect(strip.y + strip.height).toBeLessThanOrEqual(viewport.height);
    expect(strip.y).toBeGreaterThan(viewport.height * 0.75);

    await modal.getByRole('button', { name: 'Result' }).click();
    await expect(modal).toContainText('Solver help');
    await modal.getByRole('button', { name: 'View board' }).click();
    await again.click();
    await expect(modal).toHaveCount(0);
    await expectBoard(page, createGame(EASY, SEED));

    // The next result is shown in full again.
    await tile(page, FIRST).click();
    await tile(page, mine).click();
    await expect(modal).toContainText('Solver help');
  });

  test('the top bar still works behind the result', async ({ page }) => {
    await start(page, { assist: 'off' });
    await tile(page, FIRST).click();
    await tile(page, minesOf(opened(SEED))[0]!).click();
    await expect(resultModal(page)).toBeVisible();

    await openPanel(page);
    await settingsPanel(page).getByRole('button', { name: 'Normal' }).click();
    await expect(resultModal(page)).toHaveCount(0);
    await expect(tiles(page)).toHaveCount(256);
  });
});

test.describe('modes and sizing', () => {
  test('the presets and the custom sliders change the board', async ({
    page,
  }) => {
    await start(page);
    await openPanel(page);
    const panel = settingsPanel(page);

    await panel.getByRole('button', { name: 'Normal' }).click();
    await expect(tiles(page)).toHaveCount(16 * 16);
    await expect(bombsLeft(page)).toHaveText('40');

    await panel.getByRole('button', { name: 'Difficult' }).click();
    await expect(tiles(page)).toHaveCount(16 * 30);
    await expect(bombsLeft(page)).toHaveText('99');

    // Custom starts from the board in play and does not restart it.
    await panel.getByRole('button', { name: 'Custom' }).click();
    await expect(tiles(page)).toHaveCount(16 * 30);
    await page.locator('#rowRange').fill('5');
    await expect(tiles(page)).toHaveCount(5 * 30);
    await expect(bombsLeft(page)).toHaveText('30');
    await page.locator('#mineRange').fill('7');
    await expect(bombsLeft(page)).toHaveText('7');

    await panel.getByRole('button', { name: 'Easy' }).click();
    await expect(tiles(page)).toHaveCount(81);
  });

  test('a reload keeps the chosen board and starts a new game on it', async ({
    page,
  }) => {
    const normal = { rows: 16, cols: 16, mines: 40 };
    await start(page, { assist: 'off' });
    await openPanel(page);
    await settingsPanel(page).getByRole('button', { name: 'Normal' }).click();
    await closePanel(page);
    await expect(tiles(page)).toHaveCount(256);

    // A game under way: a tile opened, a flag placed, the clock running.
    await tile(page, 0).click();
    await tile(page, 255).click({ button: 'right' });
    await expectBoard(page, toggleFlag(opened(SEED, normal, 0), 255));
    await expect(time(page)).toHaveText('00:01', { timeout: 3000 });

    await page.reload();
    await expectBoard(page, createGame(normal, SEED));
    await expect(time(page)).toHaveText('00:00');
    await expect(bombsLeft(page)).toHaveText('40');
    await openPanel(page);
    await expect(
      settingsPanel(page).getByRole('button', { name: 'Normal' }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  test('a reload keeps a custom board and its sliders', async ({ page }) => {
    await start(page);
    await openPanel(page);
    const panel = settingsPanel(page);
    const custom = panel.getByRole('button', { name: 'Custom' });

    // Custom is kept even while its size is still that of the easy board.
    await custom.click();
    await page.reload();
    await expect(tiles(page)).toHaveCount(81);
    await openPanel(page);
    await expect(custom).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#rowRange')).toHaveValue('9');

    await page.locator('#rowRange').fill('5');
    await page.locator('#columnRange').fill('12');
    await page.locator('#mineRange').fill('7');
    await expect(tiles(page)).toHaveCount(5 * 12);

    await page.reload();
    await expect(tiles(page)).toHaveCount(5 * 12);
    await expect(bombsLeft(page)).toHaveText('7');
    await openPanel(page);
    await expect(custom).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#rowRange')).toHaveValue('5');
    await expect(page.locator('#columnRange')).toHaveValue('12');
    await expect(page.locator('#mineRange')).toHaveValue('7');
  });

  test('the board fits under the top bar with square tiles, also after a resize', async ({
    page,
  }) => {
    await start(page);
    await openPanel(page);
    await settingsPanel(page)
      .getByRole('button', { name: 'Difficult' })
      .click();
    await closePanel(page);
    await expect(tiles(page)).toHaveCount(480);

    const fits = async () => {
      const viewport = page.viewportSize()!;
      const nav = (await page.getByRole('banner').boundingBox())!;
      const first = (await tile(page, 0).boundingBox())!;
      const last = (await tile(page, 479).boundingBox())!;
      expect(Math.abs(first.width - first.height)).toBeLessThan(0.5);
      expect(first.width).toBeGreaterThan(8);
      expect(first.y).toBeGreaterThanOrEqual(nav.y + nav.height);
      expect(first.x).toBeGreaterThanOrEqual(0);
      expect(last.x + last.width).toBeLessThanOrEqual(viewport.width);
      expect(last.y + last.height).toBeLessThanOrEqual(viewport.height);
      // 30 columns: the board keeps its shape, only the tiles change size.
      expect(last.x - first.x).toBeCloseTo(29 * first.width, 0);
    };
    await fits();
    await page.setViewportSize({ width: 520, height: 900 });
    await fits();
    await page.setViewportSize({ width: 1600, height: 500 });
    await fits();
  });
});

test.describe('auto-flag, the default', () => {
  test('flags exactly the tiles the solver proves to be mines', async ({
    page,
  }) => {
    await start(page);
    await tile(page, FIRST).click();
    const game = opened(SEED);
    const { mines } = solve(toView(game));
    expect(mines.length).toBeGreaterThan(0);

    await expect.poll(() => flagged(page)).toEqual(mines);
    await expect(bombsLeft(page)).toHaveText(String(10 - mines.length));
  });
});

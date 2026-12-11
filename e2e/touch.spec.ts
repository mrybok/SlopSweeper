import type { Page } from '@playwright/test';
import { neighbours } from '../src/core/board';
import { chord, reveal, toggleFlag } from '../src/core/game';
import {
  chordable,
  closedSafeTiles,
  EASY,
  expect,
  expectBoard,
  FIRST,
  HINTED,
  minesOf,
  NOT_COUNTED,
  opened,
  SAFE_SEED,
  SEED,
  settingsPanel,
  start,
  test,
  tile,
  tiles,
} from './helpers';

/**
 * Holds a finger on a tile through the browser's own touch input, so the
 * page gets the same pointer, context-menu and click events a real press on
 * a touch screen produces.
 */
async function press(page: Page, index: number, ms: number): Promise<void> {
  const box = (await tile(page, index).boundingBox())!;
  const point = {
    x: Math.round(box.x + box.width / 2),
    y: Math.round(box.y + box.height / 2),
  };
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [point],
  });
  await page.waitForTimeout(ms);
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  });
  await cdp.detach();
}

test.describe('touch', () => {
  test('a tap opens a tile', async ({ page }) => {
    await start(page, { assist: 'off' });
    await tile(page, FIRST).tap();
    await expectBoard(page, opened(SEED));
  });

  test('a long press flags without opening, and taps work afterwards', async ({
    page,
  }) => {
    await start(page, { assist: 'off' });
    await tile(page, FIRST).tap();
    let game = opened(SEED);
    const mine = minesOf(game)[0]!;

    await press(page, mine, 800);
    game = toggleFlag(game, mine);
    await expectBoard(page, game);
    await expect(page.getByTitle('Mines left')).toHaveText('9');
    // Neither the release nor any late event may open or unflag it.
    await page.waitForTimeout(700);
    await expectBoard(page, game);

    const safe = closedSafeTiles(game)[0]!;
    await tile(page, safe).tap();
    game = reveal(game, safe);
    await expectBoard(page, game);

    // A second long press takes the flag off again.
    await press(page, mine, 800);
    await expectBoard(page, toggleFlag(game, mine));
  });

  test('a press shorter than the long press opens the tile', async ({
    page,
  }) => {
    await start(page, { assist: 'off' });
    await press(page, FIRST, 150);
    await expectBoard(page, opened(SEED));
  });

  test('a double tap on a number opens its neighbours', async ({ page }) => {
    await start(page, { assist: 'off' });
    await tile(page, FIRST).tap();
    let game = opened(SEED);
    const number = chordable(game);
    for (const near of neighbours(EASY, number)) {
      if (game.mineMask[near] !== 1) continue;
      await press(page, near, 800);
      game = toggleFlag(game, near);
    }
    await expectBoard(page, game);

    await tile(page, number).tap();
    await tile(page, number).tap();
    await expectBoard(page, chord(game, number));
  });

  test('the hint button gives touch players a hint', async ({ page }) => {
    await start(page, { assist: 'hints' });
    await tile(page, FIRST).tap();
    await page.getByRole('button', { name: 'Hint' }).tap();
    await expect(page.locator(HINTED)).toHaveCount(1);
  });

  test('the settings button opens the panel, and a preset closes it again', async ({
    page,
  }) => {
    await start(page);
    const panel = settingsPanel(page);
    await expect(panel).toBeHidden();

    await page.getByRole('button', { name: 'Settings' }).tap();
    await expect(panel).toBeVisible();
    await panel.getByRole('button', { name: 'Off' }).tap();
    await expect(panel).toBeVisible();

    // Difficult stands upright on a screen that is taller than wide.
    await panel.getByRole('button', { name: 'Difficult' }).tap();
    await expect(panel).toBeHidden();
    const upright = async () => {
      await expect(tiles(page)).toHaveCount(480);
      const first = (await tile(page, 0).boundingBox())!;
      const endOfRow = (await tile(page, 15).boundingBox())!;
      const nextRow = (await tile(page, 16).boundingBox())!;
      expect(endOfRow.y).toBeCloseTo(first.y, 0);
      expect(nextRow.y).toBeGreaterThan(first.y);
      expect(endOfRow.x + endOfRow.width).toBeLessThanOrEqual(
        page.viewportSize()!.width,
      );
    };
    await upright();

    // And is there, upright, on the next visit.
    await page.reload();
    await upright();
  });

  test('the panel fits the narrowest phone, and starting a game from it closes it', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await start(page);
    await page.getByRole('button', { name: 'Settings' }).tap();
    const panel = settingsPanel(page);
    await expect(panel).toBeVisible();
    await panel.getByRole('button', { name: 'Custom' }).tap();

    // Every control is on the screen, sideways; the panel scrolls if it is
    // taller than the screen.
    for (const name of [
      'New game',
      'Easy',
      'Custom',
      'Safe tile',
      'Safe area',
      'Off',
      'Hints only',
      'Chances',
      'Scores',
      'System',
      'Dark',
      'Reset all records',
    ]) {
      const button = panel.getByRole('button', { name, exact: true });
      await button.scrollIntoViewIfNeeded();
      await expect(button).toBeInViewport({ ratio: 1 });
    }
    for (const id of ['#rowRange', '#columnRange', '#mineRange']) {
      await panel.locator(id).scrollIntoViewIfNeeded();
      await expect(panel.locator(id)).toBeInViewport({ ratio: 1 });
    }
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
    ).toBe(true);

    // The question before the records go fits too, and a tap answers it.
    await panel.getByRole('button', { name: 'Reset all records' }).tap();
    const question = page.getByRole('alertdialog');
    await expect(question).toBeInViewport({ ratio: 1 });
    const answer = question.getByRole('button', { name: 'Cancel' });
    // A second tap straight after the first is a slip, and answers nothing.
    await page.waitForTimeout(450);
    await answer.tap();
    await expect(question).toHaveCount(0);
    await expect(panel).toBeVisible();

    await panel.getByRole('button', { name: 'New game' }).tap();
    await expect(panel).toBeHidden();
  });

  test('the weights slider fits the panel on the narrowest phone', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await start(page);
    await page.getByRole('button', { name: 'Settings' }).tap();
    const panel = settingsPanel(page);
    await expect(panel).toBeVisible();

    const slider = panel.locator('#safetyRange');
    for (const part of [
      slider,
      panel.getByText('Safety 87.5%'),
      panel.getByText('Progress 12.5%'),
    ]) {
      const box = (await part.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(320);
    }
    // Wide enough to drag.
    expect((await slider.boundingBox())!.width).toBeGreaterThan(100);
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
    ).toBe(true);
  });

  test('the top bar stays on one line on a phone, whatever the font', async ({
    page,
  }) => {
    await start(page);
    await tile(page, FIRST).tap();

    const oneLine = async () => {
      const width = page.viewportSize()!.width;
      const centres: number[] = [];
      const parts = [
        page.getByTitle('Chance of a mine on a tile away from every number'),
        page.getByTitle('Time', { exact: true }),
        page.getByTitle('Mines left'),
        page.getByRole('button', { name: 'Hint' }),
        page.getByRole('button', { name: 'How to play' }),
        page.getByRole('link', { name: 'How the solver guesses' }),
        page.getByRole('button', { name: 'Settings' }),
      ];
      // The mark gives its room up on a narrow phone.
      const brand = page.locator('.brand');
      if (await brand.isVisible()) parts.push(brand);
      for (const part of parts) {
        const box = (await part.boundingBox())!;
        centres.push(box.y + box.height / 2);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }
      expect(Math.max(...centres) - Math.min(...centres)).toBeLessThan(4);
    };
    await oneLine();
    await page.setViewportSize({ width: 320, height: 568 });
    await oneLine();
    await page.setViewportSize({ width: 412, height: 839 });

    // Fonts differ between systems. Much wider text must cost the name its
    // room, not push the figures onto a second line or off the screen.
    await page.addStyleTag({
      content:
        '* { font-family: "Courier New", monospace !important;' +
        ' letter-spacing: 0.2em !important; }',
    });
    await oneLine();
  });

  test('the mark of a game the solver played in fits the top bar too', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await start(page, { seed: SAFE_SEED });
    await tile(page, FIRST).tap();
    await expect(page.locator('.chance').first()).toBeVisible();
    await page.keyboard.press('0');
    const mark = page.getByTitle(NOT_COUNTED);
    await expect(mark).toContainText('😛');

    const centres: number[] = [];
    for (const part of [
      mark,
      page.getByTitle('Mines left'),
      page.getByRole('button', { name: 'Hint' }),
      page.getByRole('link', { name: 'How the solver guesses' }),
      page.getByRole('button', { name: 'Settings' }),
    ]) {
      const box = (await part.boundingBox())!;
      centres.push(box.y + box.height / 2);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(320);
    }
    expect(Math.max(...centres) - Math.min(...centres)).toBeLessThan(4);
  });
});

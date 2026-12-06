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
  minesOf,
  modePanel,
  opened,
  SAFE_SEED,
  SEED,
  start,
  test,
  tile,
  tiles,
  TIME_NOT_KEPT,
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
    await expect(page.getByTitle('Bombs left')).toHaveText('9');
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
    await start(page, { assist: 'shading' });
    await tile(page, FIRST).tap();
    await page.getByRole('button', { name: 'Hint' }).tap();
    await expect(
      page.locator('[data-index][style*="rgb(0, 0, 255)"]'),
    ).toHaveCount(1);
  });

  test('the mode button opens the panel, and a preset closes it again', async ({
    page,
  }) => {
    await start(page);
    const panel = modePanel(page);
    await expect(panel).toBeHidden();

    await page.getByRole('button', { name: 'Game modes' }).tap();
    await expect(panel).toBeVisible();
    await panel.getByRole('button', { name: 'Off' }).tap();
    await expect(panel).toBeVisible();

    // Difficult stands upright on a screen that is taller than wide.
    await panel.getByRole('button', { name: 'DIFFICULT' }).tap();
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

  test('the weights slider fits the panel on the narrowest phone', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await start(page);
    await page.getByRole('button', { name: 'Game modes' }).tap();
    const panel = modePanel(page);
    await expect(panel).toBeVisible();

    const slider = panel.locator('#safetyRange');
    for (const part of [
      slider,
      panel.getByText('Safety 90%'),
      panel.getByText('Progress 10%'),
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

  test('the navbar stays on one line on a phone, whatever the font', async ({
    page,
  }) => {
    await start(page);
    await tile(page, FIRST).tap();

    const oneLine = async () => {
      const width = page.viewportSize()!.width;
      const centres: number[] = [];
      for (const part of [
        page.locator('.navbar-brand'),
        page.getByTitle('Chance of a mine on a tile away from every number'),
        page.getByTitle('Time', { exact: true }),
        page.getByTitle('Bombs left'),
        page.getByRole('button', { name: 'Game modes' }),
      ]) {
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

  test('the mark of a game the solver opened tiles in fits the navbar too', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await start(page, { seed: SAFE_SEED });
    await tile(page, FIRST).tap();
    await expect(page.locator('.chance').first()).toBeVisible();
    await page.keyboard.press('0');
    const mark = page.getByTitle(TIME_NOT_KEPT);
    await expect(mark).toContainText('😛');

    const centres: number[] = [];
    for (const part of [
      mark,
      page.getByTitle('Bombs left'),
      page.getByRole('button', { name: 'Game modes' }),
    ]) {
      const box = (await part.boundingBox())!;
      centres.push(box.y + box.height / 2);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(320);
    }
    expect(Math.max(...centres) - Math.min(...centres)).toBeLessThan(4);
  });
});

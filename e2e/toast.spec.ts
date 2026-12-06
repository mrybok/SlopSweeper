import type { Page } from '@playwright/test';
import { reveal } from '../src/core/game';
import {
  chooseAssist,
  closedSafeTiles,
  expect,
  expectBoard,
  FIRST,
  minesOf,
  opened,
  SEED,
  start,
  test,
  tile,
} from './helpers';

declare global {
  interface Window {
    /** While true, the page is told that the solver gave up. */
    solverGivesUp?: boolean;
  }
}

/**
 * Lets a test have the solver give up. A position the real solver cannot
 * count takes a long game on a large board to reach, so its answers are
 * marked as given up on their way from the worker to the page instead.
 */
async function givesUpOnDemand(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const listen = Worker.prototype.addEventListener;
    Worker.prototype.addEventListener = function (
      this: Worker,
      type: string,
      listener: EventListenerOrEventListenerObject,
      options?: boolean | AddEventListenerOptions,
    ): void {
      if (type !== 'message' || typeof listener !== 'function') {
        listen.call(this, type, listener, options);
        return;
      }
      listen.call(
        this,
        type,
        (event) => {
          const { data } = event as MessageEvent;
          listener(
            window.solverGivesUp === true && data.kind === 'solve'
              ? new MessageEvent('message', {
                  data: {
                    ...data,
                    result: { ...data.result, status: 'partial' },
                  },
                })
              : event,
          );
        },
        options,
      );
    } as typeof Worker.prototype.addEventListener;
  });
}

const giveUp = (page: Page, on: boolean) =>
  page.evaluate((value) => {
    window.solverGivesUp = value;
  }, on);

test.describe('when the solver gives up', () => {
  test('a message says so for a while, once', async ({ page }) => {
    await givesUpOnDemand(page);
    // With hints only, where the board stays the engine's own: no flags.
    await start(page, { assist: 'hints' });
    const toast = page.getByRole('alert');
    let game = opened(SEED);
    /** Opens one more safe tile, and waits for the solver's answer to it. */
    const move = async () => {
      const safe = closedSafeTiles(game)[0]!;
      await tile(page, safe).click();
      game = reveal(game, safe);
      expect(game.status).toBe('playing');
      await expectBoard(page, game);
      await page.waitForTimeout(400);
    };

    await tile(page, FIRST).click();
    await expectBoard(page, game);
    await page.waitForTimeout(400);
    await expect(toast).toHaveCount(0);
    const barHeight = async () =>
      (await page.getByRole('banner').boundingBox())!.height;
    const height = await barHeight();

    await giveUp(page, true);
    await move();
    await expect(toast).toBeVisible();
    await expect(toast).toContainText('The solver gave up');
    await expect(toast).toContainText('Too many combinations');
    // It lies over the page and moves nothing on it.
    expect(await barHeight()).toBe(height);
    const box = (await toast.boundingBox())!;
    const { width, height: tall } = page.viewportSize()!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.y + box.height).toBeLessThanOrEqual(tall);

    // It goes by itself, and a move made while the solver still gives up
    // does not bring it back.
    await expect(toast).toHaveCount(0, { timeout: 10_000 });
    await move();
    await expect(toast).toHaveCount(0);

    // After a position the solver could count, it is news again.
    await giveUp(page, false);
    await move();
    await expect(toast).toHaveCount(0);
    await giveUp(page, true);
    await move();
    await expect(toast).toBeVisible();
    await toast.getByRole('button', { name: 'Close' }).click();
    await expect(toast).toHaveCount(0);
  });

  test('nothing is said with solver help off, or once the game is over', async ({
    page,
  }) => {
    await givesUpOnDemand(page);
    await start(page, { assist: 'off' });
    await giveUp(page, true);
    const toast = page.getByRole('alert');
    await tile(page, FIRST).click();
    const game = opened(SEED);
    await expectBoard(page, game);
    await page.waitForTimeout(400);
    await expect(toast).toHaveCount(0);

    // With help on a hint goes by what the solver worked out, so it is said.
    await chooseAssist(page, 'Hints only');
    await expect(toast).toBeVisible();

    await tile(page, minesOf(game)[0]!).click({ force: true });
    await expect(page.getByRole('dialog')).toContainText('Game over');
    await expect(toast).toHaveCount(0);
  });

  test('the message fits the narrowest phone', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await givesUpOnDemand(page);
    await start(page);
    await giveUp(page, true);
    await tile(page, FIRST).click();
    const toast = page.getByRole('alert');
    await expect(toast).toBeVisible();
    const box = (await toast.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    expect(box.y + box.height).toBeLessThanOrEqual(568);
    await expect(toast.getByRole('button', { name: 'Close' })).toBeInViewport({
      ratio: 1,
    });
  });
});

import type { Page } from '@playwright/test';
import { toView } from '../src/core/game';
import { solve } from '../src/core/solver';
import { CLOSED } from '../src/core/types';
import {
  chooseAssist,
  expect,
  expectBoard,
  FIRST,
  flagged,
  hoverPanelOpen,
  modePanel,
  opened,
  resultModal,
  SEED,
  start,
  storedBestTimes,
  test,
  tile,
  win,
} from './helpers';

const game = opened(SEED);
const view = toView(game);
const solver = solve(view);
const closed = [...view.cells.keys()].filter((i) => view.cells[i] === CLOSED);

const residual = (page: Page) =>
  page.getByTitle('Chance of a mine on a tile away from every number');

/** The inline background of every closed tile, by index. */
async function shades(page: Page): Promise<Record<number, string>> {
  return page
    .locator('[data-index][aria-label*=", closed"]')
    .evaluateAll((elements) =>
      Object.fromEntries(
        elements.map((element) => [
          Number((element as HTMLElement).dataset.index),
          (element as HTMLElement).style.backgroundColor,
        ]),
      ),
    );
}

const expectedShades = Object.fromEntries(
  closed.map((i) => [
    i,
    `rgb(${Math.round(solver.probabilities[i]! * 255)}, 0, 0)`,
  ]),
);

test.describe('solver help', () => {
  test('percentages: the page shows the figures the solver computes', async ({
    page,
  }) => {
    await start(page, { assist: 'percentages' });
    await tile(page, FIRST).click();
    await expectBoard(page, game);

    // The figures come from the worker of the production build; `solver` was
    // computed here from the source. They must agree on every closed tile.
    for (const i of closed) {
      const percent = Math.round(solver.probabilities[i]! * 100);
      await expect(tile(page, i)).toHaveAttribute(
        'aria-label',
        new RegExp(`, closed, ${percent}% mine$`),
      );
      await expect(tile(page, i)).toHaveText(
        solver.frontier[i] === 1 ? String(percent) : '',
      );
    }
    expect(await shades(page)).toEqual(expectedShades);
    await expect(residual(page)).toHaveText(
      `${(solver.residual! * 100).toFixed(1)}%`,
    );
    expect(page.workers()).toHaveLength(1);
    // Proven mines are shown as certain but are not flagged at this level.
    expect(await flagged(page)).toEqual([]);
  });

  test('off: nothing from the solver reaches the page', async ({ page }) => {
    await start(page, { assist: 'off' });
    await tile(page, FIRST).click();
    await expectBoard(page, game);
    // Give an answer time to arrive, were one going to be shown.
    await page.waitForTimeout(300);

    await expect(page.locator('.chance')).toHaveCount(0);
    await expect(page.locator('[aria-label$="% mine"]')).toHaveCount(0);
    expect(new Set(Object.values(await shades(page)))).toEqual(new Set(['']));
    await expect(residual(page)).toHaveCount(0);
    expect(await flagged(page)).toEqual([]);

    await page.keyboard.press('Enter');
    await expect(
      page.locator('[data-index][style*="rgb(0, 0, 255)"]'),
    ).toHaveCount(0);
  });

  test('shading: colours without figures', async ({ page }) => {
    await start(page, { assist: 'shading' });
    await tile(page, FIRST).click();
    await expect.poll(() => shades(page)).toEqual(expectedShades);

    await expect(page.locator('.chance')).toHaveCount(0);
    await expect(page.locator('[aria-label$="% mine"]')).toHaveCount(0);
    await expect(residual(page)).toHaveCount(0);
    expect(await flagged(page)).toEqual([]);
  });

  test('the level can be changed during a game and is remembered', async ({
    page,
  }) => {
    await start(page, { assist: 'off' });
    await tile(page, FIRST).click();
    await expectBoard(page, game);

    await chooseAssist(page, 'Shading');
    await expect.poll(() => shades(page)).toEqual(expectedShades);
    await expect(page.locator('.chance')).toHaveCount(0);

    await chooseAssist(page, 'Percentages');
    await expect(page.locator('.chance')).not.toHaveCount(0);
    await expect(residual(page)).toBeVisible();
    expect(await flagged(page)).toEqual([]);

    await chooseAssist(page, 'Auto-flag');
    await expect.poll(() => flagged(page)).toEqual(solver.mines);

    await chooseAssist(page, 'Shading');
    await page.reload();
    await hoverPanelOpen(page);
    await expect(
      modePanel(page).getByRole('button', { name: 'Shading' }),
    ).toHaveAttribute('aria-pressed', 'true');
  });
});

test.describe('best times per level', () => {
  test('a win is recorded under the level it was played at', async ({
    page,
  }) => {
    await start(page, { assist: 'off' });
    await tile(page, FIRST).click();
    await win(page, game);

    const modal = resultModal(page);
    await expect(modal).toContainText('YOU HAVE WON');
    await expect(modal).toContainText('New best time');
    await expect(modal.getByText('Off', { exact: true })).toBeVisible();
    expect(Object.keys(await storedBestTimes(page))).toEqual(['9x9x10:off']);

    // The same board with the figures showing has a best time of its own.
    await modal.getByRole('button', { name: 'PLAY AGAIN' }).click();
    await chooseAssist(page, 'Percentages');
    await tile(page, FIRST).click();
    await win(page, game);
    await expect(modal).toContainText('New best time');
    await expect(modal.getByText('Percentages', { exact: true })).toBeVisible();
    expect(Object.keys(await storedBestTimes(page)).toSorted()).toEqual([
      '9x9x10:off',
      '9x9x10:percentages',
    ]);

    // Reset forgets this level's time and leaves the other.
    const reset = modal.getByRole('button', { name: 'Reset' });
    await reset.click();
    await expect(reset).toBeDisabled();
    expect(Object.keys(await storedBestTimes(page))).toEqual(['9x9x10:off']);
  });

  test('help switched on for a moment still counts', async ({ page }) => {
    await start(page, { assist: 'off' });
    await tile(page, FIRST).click();
    await expectBoard(page, game);
    await chooseAssist(page, 'Shading');
    await chooseAssist(page, 'Off');
    await win(page, game);

    const modal = resultModal(page);
    await expect(modal.getByText('Shading', { exact: true })).toBeVisible();
    expect(Object.keys(await storedBestTimes(page))).toEqual([
      '9x9x10:shading',
    ]);
  });

  test('a time from before levels existed counts as full help', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem(
        'websweeper:bestTimes:v1',
        JSON.stringify({ '9x9x10': 1 }),
      );
    });
    await start(page);
    await tile(page, FIRST).click();
    await win(page, game);

    const modal = resultModal(page);
    await expect(modal.getByText('Auto-flag', { exact: true })).toBeVisible();
    await expect(modal).not.toContainText('New best time');
    expect(await storedBestTimes(page)).toEqual({ '9x9x10': 1 });
  });
});

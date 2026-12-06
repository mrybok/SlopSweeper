import type { Page } from '@playwright/test';
import { createGame } from '../src/core/game';
import {
  closePanel,
  EASY,
  expect,
  expectBoard,
  FIRST,
  opened,
  openPanel,
  SEED,
  settingsPanel,
  start,
  test,
  tile,
} from './helpers';

const THEME_STORAGE_KEY = 'websweeper:theme:v1';

/** Whether the page is drawn dark: its background is darker than its text. */
async function isDark(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const style = getComputedStyle(document.body);
    const [back, text] = [style.backgroundColor, style.color].map((colour) => {
      const [r, g, b] = colour.match(/[\d.]+/g)!.map(Number);
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    });
    return back! < text!;
  });
}

const themeOnRoot = (page: Page) =>
  page.evaluate(() => document.documentElement.dataset.theme ?? null);

test.describe('the settings panel', () => {
  test('opens with its button and closes with it, with Escape and with a press elsewhere', async ({
    page,
  }) => {
    await start(page);
    const panel = settingsPanel(page);
    const button = page.getByRole('button', { name: 'Settings' });
    await expect(panel).toBeHidden();
    await expect(button).toHaveAttribute('aria-expanded', 'false');

    await button.click();
    await expect(panel).toBeVisible();
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await button.click();
    await expect(panel).toBeHidden();

    // The mouse passing over the top bar does not open it.
    await page.getByRole('banner').hover({ position: { x: 5, y: 5 } });
    await expect(panel).toBeHidden();

    await button.click();
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();

    // A press on the page beside it closes it; one inside it does not.
    await button.click();
    await panel.getByText('Solver help').click();
    await expect(panel).toBeVisible();
    await page.mouse.click(5, page.viewportSize()!.height - 5);
    await expect(panel).toBeHidden();
  });

  test('says which board is in play, and its button starts that board over', async ({
    page,
  }) => {
    await start(page, { assist: 'off' });
    await tile(page, FIRST).click();
    await expectBoard(page, opened(SEED));

    await openPanel(page);
    const panel = settingsPanel(page);
    await expect(panel).toContainText('9 × 9, 10 mines');
    await panel.getByRole('button', { name: 'New game' }).click();
    await expectBoard(page, createGame(EASY, SEED));
    await expect(page.getByTitle('Time', { exact: true })).toHaveText('00:00');
    // A mouse may have more to set: the panel stays.
    await expect(panel).toBeVisible();

    await panel.getByRole('button', { name: 'Normal' }).click();
    await expect(panel).toContainText('16 × 16, 40 mines');
  });

  test('shows what the chosen level of solver help gives', async ({ page }) => {
    await start(page);
    await openPanel(page);
    const panel = settingsPanel(page);
    await expect(panel).toContainText('a flag on every tile proven');
    await panel.getByRole('button', { name: 'Off' }).click();
    await expect(panel).toContainText('Plain Minesweeper');
    await expect(panel).not.toContainText('a flag on every tile proven');
  });
});

test.describe('the theme', () => {
  for (const scheme of ['light', 'dark'] as const) {
    test.describe(`on a ${scheme} device`, () => {
      test.use({ colorScheme: scheme });

      test('follows the device until one is chosen', async ({ page }) => {
        await start(page);
        expect(await isDark(page)).toBe(scheme === 'dark');
        expect(await themeOnRoot(page)).toBeNull();
        await openPanel(page);
        await expect(
          settingsPanel(page).getByRole('button', { name: 'System' }),
        ).toHaveAttribute('aria-pressed', 'true');
      });

      test('can be held to the other one, which is remembered', async ({
        page,
      }) => {
        const other = scheme === 'dark' ? 'light' : 'dark';
        const label = scheme === 'dark' ? 'Light' : 'Dark';
        await start(page, { assist: 'off' });
        await tile(page, FIRST).click();
        await openPanel(page);
        const panel = settingsPanel(page);

        await panel.getByRole('button', { name: label }).click();
        await expect(
          panel.getByRole('button', { name: label }),
        ).toHaveAttribute('aria-pressed', 'true');
        expect(await isDark(page)).toBe(other === 'dark');
        expect(await themeOnRoot(page)).toBe(other);
        expect(
          await page.evaluate(
            (key) => localStorage.getItem(key),
            THEME_STORAGE_KEY,
          ),
        ).toBe(other);
        // The game went on.
        await closePanel(page);
        await expectBoard(page, opened(SEED));

        await page.reload();
        expect(await themeOnRoot(page)).toBe(other);
        expect(await isDark(page)).toBe(other === 'dark');

        // Back to following the device.
        await openPanel(page);
        await panel.getByRole('button', { name: 'System' }).click();
        await expect.poll(() => themeOnRoot(page)).toBeNull();
        expect(await isDark(page)).toBe(scheme === 'dark');
      });
    });
  }

  test('changes with the device while the page follows it', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await start(page);
    expect(await isDark(page)).toBe(false);
    await page.emulateMedia({ colorScheme: 'dark' });
    expect(await isDark(page)).toBe(true);
  });

  test('gives the browser the colour of the top bar for its own bars', async ({
    page,
  }) => {
    const colours = () =>
      page.evaluate(() => ({
        meta: document
          .querySelector('meta[name="theme-color"]')
          ?.getAttribute('content'),
        bar: getComputedStyle(document.querySelector('header')!)
          .backgroundColor,
      }));
    await page.emulateMedia({ colorScheme: 'light' });
    await start(page);
    const light = await colours();
    expect(light.meta).toBe(light.bar);

    await openPanel(page);
    await settingsPanel(page).getByRole('button', { name: 'Dark' }).click();
    await expect.poll(async () => (await colours()).meta).not.toBe(light.meta);
    const dark = await colours();
    expect(dark.meta).toBe(dark.bar);

    // And follows the device when the page does.
    await settingsPanel(page).getByRole('button', { name: 'System' }).click();
    await expect.poll(async () => (await colours()).meta).toBe(light.meta);
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect.poll(async () => (await colours()).meta).toBe(dark.meta);
  });

  test('a tile keeps its text readable in both themes', async ({ page }) => {
    // A closed tile is dark with pale figures whatever the theme, so the
    // one shade works for both.
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await start(page, { assist: 'percentages', safety: 100 });
      await tile(page, FIRST).click();
      const figure = page.locator('.tile.rated:has(.chance)').first();
      await expect(figure).toBeVisible();
      const contrast = await figure.evaluate((element) => {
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
      expect(contrast).toBeGreaterThan(3);
    }
  });
});

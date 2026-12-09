import type { Page } from '@playwright/test';
import { createGame } from '../src/core/game';
import {
  ASSIST_STORAGE_KEY,
  BEST_TIMES_STORAGE_KEY,
  closePanel,
  EASY,
  expect,
  expectBoard,
  FIRST,
  opened,
  openPanel,
  RESULTS_STORAGE_KEY,
  resultModal,
  SEED,
  settingsPanel,
  start,
  storedBestTimes,
  storedResults,
  test,
  tile,
  win,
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

  test('M shows and hides it, and the focus goes with it and comes back', async ({
    page,
  }) => {
    await start(page);
    const panel = settingsPanel(page);
    await tile(page, FIRST).click();
    await expect(tile(page, FIRST)).toBeFocused();

    await page.keyboard.press('m');
    await expect(panel).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Settings' }),
    ).toHaveAttribute('aria-expanded', 'true');
    // The panel has the focus, so Tab goes on inside it.
    await expect(panel).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(panel.getByRole('button', { name: 'New game' })).toBeFocused();
    await page.keyboard.press('m');
    await expect(panel).toBeHidden();
    await expect(tile(page, FIRST)).toBeFocused();

    // A capital is the same key. On one of the panel's sliders it still
    // closes the panel: a slider has no use for the letter.
    await page.keyboard.press('Shift+M');
    await expect(panel).toBeVisible();
    await panel.locator('#safetyRange').focus();
    await page.keyboard.press('m');
    await expect(panel).toBeHidden();
    await expect(tile(page, FIRST)).toBeFocused();

    // Escape gives the focus back as well.
    await page.keyboard.press('m');
    await expect(panel).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(tile(page, FIRST)).toBeFocused();

    // Opened by its button, the panel leaves the focus where the click put
    // it, and M closes it all the same.
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(panel).toBeVisible();
    await page.keyboard.press('m');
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
    await expect(panel).toContainText('weighed against');
    await panel.getByRole('button', { name: 'Chances' }).click();
    await expect(panel).toContainText('least likely mine');
    await expect(panel).not.toContainText('weighed against');
    await panel.getByRole('button', { name: 'Off' }).click();
    await expect(panel).toContainText('Plain Minesweeper');
    await expect(panel).not.toContainText('least likely mine');
  });

  test('erases every record, but only after asking', async ({ page }) => {
    await start(page);
    await tile(page, FIRST).click();
    await win(page, opened(SEED));
    const modal = resultModal(page);
    await expect(modal).toContainText('1 of 1 · 100%');
    // Records of another board as well, and something that is not the app's.
    const OTHER = '16x16x40:off+hint+area';
    await page.evaluate(
      ([timesKey, resultsKey, other]) => {
        const add = (key: string, value: unknown) =>
          localStorage.setItem(
            key,
            JSON.stringify({
              ...JSON.parse(localStorage.getItem(key)!),
              [other!]: value,
            }),
          );
        add(timesKey!, 99_000);
        add(resultsKey!, { won: 2, lost: 5 });
        localStorage.setItem('another-page', 'keep me');
      },
      [BEST_TIMES_STORAGE_KEY, RESULTS_STORAGE_KEY, OTHER],
    );
    const kept = async () => {
      expect(await storedBestTimes(page)).toEqual({
        '9x9x10': expect.any(Number),
        [OTHER]: 99_000,
      });
      expect(await storedResults(page)).toEqual({
        '9x9x10': { won: 1, lost: 0 },
        [OTHER]: { won: 2, lost: 5 },
      });
    };

    await openPanel(page);
    const panel = settingsPanel(page);
    const reset = panel.getByRole('button', { name: 'Reset all records' });
    // A dialog of its own, over the whole page.
    const question = page.getByRole('alertdialog', {
      name: 'Erase all records?',
    });
    const erase = question.getByRole('button', { name: 'Erase all' });
    const cancel = question.getByRole('button', { name: 'Cancel' });
    await expect(question).toHaveCount(0);
    /** Asks, and lets pass the moment in which an answer counts as a slip. */
    const ask = async () => {
      await reset.click();
      await expect(question).toBeVisible();
      await page.waitForTimeout(450);
    };

    // The first press only asks, and so does a double click: its second
    // click answers nothing, wherever the dialog has come up.
    await reset.dblclick();
    await expect(question).toBeVisible();
    await expect(question).toContainText('cannot be undone');
    await kept();

    // Cancel takes the question back, and the panel is still there.
    await page.waitForTimeout(450);
    await cancel.click();
    await expect(question).toHaveCount(0);
    await expect(reset).toBeFocused();
    await expect(panel).toBeVisible();
    await kept();

    // So does Escape, which closes the question and not the panel under it,
    // and so does a click beside the dialog.
    await ask();
    // The focus starts on the answer that erases nothing.
    await expect(cancel).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(question).toHaveCount(0);
    await expect(panel).toBeVisible();
    await expect(reset).toBeFocused();
    await ask();
    await page.mouse.click(5, page.viewportSize()!.height - 5);
    await expect(question).toHaveCount(0);
    await expect(panel).toBeVisible();
    await kept();

    await ask();
    await erase.click();
    await expect(question).toHaveCount(0);
    await expect(panel.getByRole('status')).toHaveText('All records erased.');
    const stored = await page.evaluate(
      (keys) => keys.map((key) => localStorage.getItem(key)),
      [
        BEST_TIMES_STORAGE_KEY,
        RESULTS_STORAGE_KEY,
        'another-page',
        ASSIST_STORAGE_KEY,
      ],
    );
    expect(stored.slice(0, 3)).toEqual([null, null, 'keep me']);

    // The result on the screen has nothing left to show, or to reset.
    await expect(modal.getByText('Best time').locator('+ dd')).toContainText(
      '–',
    );
    await expect(modal).not.toContainText('1 of 1');
    await expect(
      modal.getByRole('button', { name: 'Reset best time' }),
    ).toBeDisabled();
    await expect(
      modal.getByRole('button', { name: 'Reset games won' }),
    ).toBeDisabled();

    // The settings are not records: a level of help chosen stays chosen.
    await panel.getByRole('button', { name: 'Hints only' }).click();
    await ask();
    await erase.click();
    await expect(question).toHaveCount(0);
    expect(
      await page.evaluate(
        (key) => localStorage.getItem(key),
        ASSIST_STORAGE_KEY,
      ),
    ).toBe('hints');
    await page.reload();
    await openPanel(page);
    await expect(
      settingsPanel(page).getByRole('button', { name: 'Hints only' }),
    ).toHaveAttribute('aria-pressed', 'true');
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
      await start(page, { safety: 100 });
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

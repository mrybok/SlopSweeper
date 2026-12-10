import type { Locator, Page } from '@playwright/test';
import {
  autoFlagged,
  expect,
  expectBoard,
  FIRST,
  HINTED,
  minesOf,
  NOT_COUNTED,
  opened,
  openPanel,
  SAFE_SEED,
  SEED,
  settingsPanel,
  start,
  test,
  tile,
  tiles,
} from './helpers';

// The text on how the solver guesses (`docs/heuristics.md`) is a page of the
// app: it shows under the same top bar, in place of the board.

const TITLE = 'How the solver guesses';

/** The text, which takes the board's place. */
const text = (page: Page): Locator => page.getByRole('main');

/** The link in the top bar: to the text, and from it back to the game. */
const inBar = (page: Page, name: string): Locator =>
  page.getByRole('banner').getByRole('link', { name });

const heading = (page: Page, name: string | RegExp): Locator =>
  text(page).getByRole('heading', { name });

const hash = (page: Page): string => new URL(page.url()).hash;

/** Opens the app on the text, at a section of it or at its top. */
async function read(page: Page, section = ''): Promise<void> {
  await page.goto(`./#heuristics${section === '' ? '' : `/${section}`}`);
  await expect(heading(page, TITLE)).toBeAttached();
}

/** The pictures showing: of each picture's two versions, the one in use. */
const pictures = (page: Page): Locator => text(page).locator('img:visible');

test.describe('the text on how the solver guesses', () => {
  test('opens from the top bar, and the game is still there afterwards', async ({
    page,
  }) => {
    await start(page, { assist: 'off' });
    await tile(page, FIRST).click();
    const game = opened(SEED);
    await expectBoard(page, game);

    await inBar(page, TITLE).click();
    await expect(heading(page, TITLE)).toBeVisible();
    await expect(tiles(page)).toHaveCount(0);
    await expect(page).toHaveTitle(/How the solver guesses/);
    expect(hash(page)).toBe('#heuristics');
    // The link that led here now leads back, and says so.
    await expect(inBar(page, 'Back to the game')).toHaveAttribute(
      'aria-current',
      'page',
    );

    await inBar(page, 'Back to the game').click();
    await expectBoard(page, game);
    await expect(page).toHaveTitle('WebSweeper');

    // The name in the top bar leads back too, and is a link only over the
    // text: over the game it would lead nowhere.
    await expect(inBar(page, 'WebSweeper')).toHaveCount(0);
    await inBar(page, TITLE).click();
    await expect(inBar(page, 'WebSweeper')).toHaveAttribute(
      'title',
      'Back to the game',
    );
    await inBar(page, 'WebSweeper').click();
    await expectBoard(page, game);
    await expect(page).toHaveTitle('WebSweeper');
    await expect(inBar(page, 'WebSweeper')).toHaveCount(0);

    // The text has a way back of its own, and so has the browser.
    await inBar(page, TITLE).click();
    await text(page).getByRole('link', { name: 'Back to the game' }).click();
    await expectBoard(page, game);
    await page.goBack();
    await expect(heading(page, TITLE)).toBeVisible();
    await page.goBack();
    await expectBoard(page, game);
  });

  test('B opens it and leads back to the game', async ({ page }) => {
    await start(page, { assist: 'off' });
    await tile(page, FIRST).click();
    const game = opened(SEED);
    await expectBoard(page, game);

    await page.keyboard.press('b');
    await expect(heading(page, TITLE)).toBeVisible();
    expect(hash(page)).toBe('#heuristics');
    // The keys that scroll are the text's at once.
    await expect(text(page)).toBeFocused();
    await page.keyboard.press('b');
    await expectBoard(page, game);
    expect(hash(page)).toBe('');

    // A capital is the same key; with Ctrl held it is the browser's.
    await page.keyboard.press('Control+b');
    await expectBoard(page, game);
    await page.keyboard.press('Shift+B');
    await expect(heading(page, TITLE)).toBeVisible();
    // Back is the game again, as after a click on the link.
    await page.goBack();
    await expectBoard(page, game);
  });

  test('keeps the keys of the game from a board nobody is looking at', async ({
    page,
  }) => {
    await start(page, { seed: SAFE_SEED });
    await tile(page, FIRST).click();
    // As the page shows it: full help flags the mines it proves.
    const game = autoFlagged(opened(SAFE_SEED));
    await expectBoard(page, game);
    await expect(page.locator('.chance').first()).toBeVisible();

    await inBar(page, TITLE).click();
    await expect(heading(page, TITLE)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Hint' })).toBeDisabled();
    // Open the safe tiles, a new game, a hint, go to the hinted tile.
    for (const key of ['0', 'Shift+N', 'Enter', 't']) {
      await page.keyboard.press(key);
    }

    await inBar(page, 'Back to the game').click();
    await expectBoard(page, game);
    await expect(page.locator(HINTED)).toHaveCount(0);
    await expect(page.getByTitle(NOT_COUNTED)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Hint' })).toBeEnabled();
  });

  test('scrolls by the keyboard as soon as it shows', async ({ page }) => {
    await start(page);
    await inBar(page, TITLE).click();
    await expect(heading(page, TITLE)).toBeVisible();
    await expect(text(page)).toBeFocused();
    await page.keyboard.press('End');
    // Its last line.
    await expect(text(page).getByText('All were read on')).toBeInViewport();
    await expect(heading(page, TITLE)).not.toBeInViewport();
  });

  test('leaves the result of a game with its board', async ({ page }) => {
    await start(page, { assist: 'off' });
    await tile(page, FIRST).click();
    await tile(page, minesOf(opened(SEED))[0]!).click();
    const result = page.getByRole('dialog');
    await expect(result).toContainText('Game over');

    await inBar(page, TITLE).click();
    await expect(heading(page, TITLE)).toBeVisible();
    await expect(result).toHaveCount(0);

    await inBar(page, 'Back to the game').click();
    await expect(result).toContainText('Game over');
  });

  test('gives way to a game started from the settings', async ({ page }) => {
    await read(page);
    await openPanel(page);
    await settingsPanel(page).getByRole('button', { name: 'Normal' }).click();
    await expect(tiles(page)).toHaveCount(16 * 16);
    expect(hash(page)).toBe('');
  });

  test('is linked from the instructions, which close for it', async ({
    page,
  }) => {
    await start(page);
    await page.getByRole('button', { name: 'How to play' }).click();
    const dialog = page.getByRole('dialog', { name: 'How to play' });
    await dialog.getByRole('link', { name: TITLE }).click();
    await expect(dialog).toHaveCount(0);
    await expect(heading(page, TITLE)).toBeVisible();
  });

  test('opens at the section an address names, and its links lead to theirs', async ({
    page,
  }) => {
    await read(page, '-sources');
    await expect(heading(page, 'Sources')).toBeInViewport();
    await expect(heading(page, TITLE)).not.toBeInViewport();

    // Every link within the text names a heading that is there.
    const missing = await text(page)
      .locator('a[href^="#"]')
      .evaluateAll((links) =>
        links
          .map((link) => link.getAttribute('href')!)
          .filter((href) => {
            const id = href.replace(/^#heuristics\/?/, '');
            return (
              href !== '#' &&
              (id === href || document.getElementById(id) === null)
            );
          }),
      );
    expect(missing).toEqual([]);

    await text(page)
      .getByRole('link', { name: 'one move ahead' })
      .first()
      .click();
    await expect(heading(page, 'One move ahead')).toBeInViewport();
    expect(hash(page)).toBe('#heuristics/-one-move-ahead');
    await page.goBack();
    await expect(heading(page, 'Sources')).toBeInViewport();
  });

  test('opens its links out of the app in a tab of their own', async ({
    page,
  }) => {
    await read(page);
    const links = await text(page)
      .locator('a:not([href^="#"])')
      .evaluateAll((all) =>
        all.map((link) => ({
          href: link.getAttribute('href')!,
          target: link.getAttribute('target'),
        })),
      );
    // Following one in the same tab would end the game in progress.
    expect(links.length).toBeGreaterThan(5);
    for (const link of links) {
      expect(link.href).toMatch(/^https:\/\//);
      expect(link.target, link.href).toBe('_blank');
    }
    // What the text says of the repository's other files is read there.
    expect(links.map((link) => link.href)).toContainEqual(
      expect.stringMatching(/github\.com\/.+\/README\.md#/),
    );
  });

  for (const scheme of ['light', 'dark'] as const) {
    test.describe(`on a ${scheme} device`, () => {
      test.use({ colorScheme: scheme });

      test('shows the pictures drawn for the theme in use', async ({
        page,
      }) => {
        const other = scheme === 'dark' ? 'light' : 'dark';
        await read(page);
        // Seven diagrams and two views of the game, each drawn twice.
        await expect(text(page).locator('img')).toHaveCount(18);
        await expect(pictures(page)).toHaveCount(9);
        await expect(
          text(page).locator(`img.only-${scheme}:visible`),
        ).toHaveCount(9);

        // They load as they come into view, and every one of them does.
        for (const picture of await pictures(page).all()) {
          await picture.scrollIntoViewIfNeeded();
          await expect
            .poll(() =>
              picture.evaluate((image: HTMLImageElement) => image.naturalWidth),
            )
            .toBeGreaterThan(0);
        }

        // The theme chosen in the settings counts, not the device's.
        await openPanel(page);
        await settingsPanel(page)
          .getByRole('button', { name: other === 'dark' ? 'Dark' : 'Light' })
          .click();
        await expect(pictures(page)).toHaveCount(9);
        await expect(
          text(page).locator(`img.only-${other}:visible`),
        ).toHaveCount(9);
      });
    });
  }

  test('fits the narrowest phone', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await read(page);
    // Nothing is wider than the screen: a table scrolls inside its own box.
    expect(
      await page.evaluate(() => {
        const main = document.querySelector('main')!;
        return (
          document.documentElement.scrollWidth <=
            document.documentElement.clientWidth &&
          main.scrollWidth <= main.clientWidth
        );
      }),
    ).toBe(true);
    for (const picture of await pictures(page).all()) {
      await picture.scrollIntoViewIfNeeded();
      const box = (await picture.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(320);
      expect(box.width).toBeGreaterThan(100);
    }
  });
});

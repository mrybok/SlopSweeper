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

/**
 * A figure the app draws itself, by the name of the picture it stands for.
 * Its boards are made of the game's own tiles.
 */
const figure = (page: Page, name: string): Locator =>
  text(page).locator(`[data-figure="${name}"]`);

/** The tiles of the game's board, which is no part of the text. */
const gameTiles = (page: Page): Locator =>
  page.locator('[data-index]:not(main [data-index])');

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
    await expect(gameTiles(page)).toHaveCount(0);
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
        // Two charts and a diagram, each drawn twice. The pictures of
        // boards are not among them: those the app draws itself.
        await expect(text(page).locator('img')).toHaveCount(6);
        await expect(pictures(page)).toHaveCount(3);
        await expect(
          text(page).locator(`img.only-${scheme}:visible`),
        ).toHaveCount(3);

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
        await expect(pictures(page)).toHaveCount(3);
        await expect(
          text(page).locator(`img.only-${other}:visible`),
        ).toHaveCount(3);
      });
    });
  }

  test.describe("the figures drawn from the game's own tiles", () => {
    test('stand where the pictures of boards do, each with what it shows', async ({
      page,
    }) => {
      await read(page);
      const names = await text(page)
        .locator('[data-figure]')
        .evaluateAll((all) =>
          all.map((one) => (one as HTMLElement).dataset.figure),
        );
      expect(names).toEqual([
        'first-click',
        'lookahead',
        'endgame',
        'trade',
        'app-chances',
        'app-scores',
      ]);
      for (const name of names) {
        // Drawn, and named for a screen reader by what the picture says.
        const drawn = figure(page, name!).getByRole('figure');
        await expect(drawn).toBeVisible();
        expect(
          (await drawn.getAttribute('aria-label'))!.length,
        ).toBeGreaterThan(40);
        await expect(
          figure(page, name!).locator('[data-index]'),
        ).not.toHaveCount(0);
      }
      // The position of the text: A and B at 4.8% each, as it says.
      const ahead = figure(page, 'lookahead');
      await expect(ahead).toContainText('4.8% mine');
      await expect(ahead).toContainText(
        'Proves another tile safe in 70.0% of the layouts',
      );
      await expect(ahead).toContainText(
        'Proves another tile safe in 11.1% of the layouts',
      );
      const trade = figure(page, 'trade');
      await expect(trade).toContainText('0.9 × 92.1 + 0.1 × 56.2 = 88.5');
      await expect(trade).toContainText('0.9 × 90.9 + 0.1 × 90.9 = 90.9');
      await expect(figure(page, 'endgame')).toContainText('2 of 5');
      await expect(figure(page, 'endgame')).toContainText('3 of 5');
    });

    test('a part of a bar shows the board it leads to', async ({ page }) => {
      await read(page);
      const ahead = figure(page, 'lookahead');
      await ahead.scrollIntoViewIfNeeded();
      const a = ahead.locator('[data-index="28"]');
      await expect(a).toHaveAccessibleName(/closed, 5% mine/);
      await expect(ahead.locator('.tile.safe')).toHaveCount(0);

      // A shows a 2 in 70% of the layouts, and three tiles are then safe.
      const two = ahead.getByRole('button', { name: /^Shows 2 in 70\.0%/ });
      await two.hover();
      await expect(ahead).toContainText('If A shows 2');
      await expect(a).toHaveAccessibleName(/open, 2$/);
      await expect(ahead.locator('.tile.safe')).toHaveCount(3);
      await expect(ahead).toContainText('3 tiles proven safe');

      // Where it is a mine the game is lost.
      await ahead
        .getByRole('button', { name: /^A mine in 4\.8%/ })
        .first()
        .hover();
      await expect(ahead).toContainText('If A is a mine');
      await expect(a).toHaveAccessibleName(/, mine$/);

      // Pointed at nothing, the board is the position again.
      await ahead.getByText('What opening the tile leads to').hover();
      await expect(ahead).toContainText('Chance of a mine, in percent');
      await expect(a).toHaveAccessibleName(/closed, 5% mine/);
      await expect(ahead.locator('.tile.safe')).toHaveCount(0);

      // The keyboard points as well: the arrows move along a bar.
      await two.focus();
      await expect(ahead).toContainText('If A shows 2');
      await page.keyboard.press('ArrowRight');
      await expect(ahead).toContainText('If A shows 3');
      await page.keyboard.press('ArrowLeft');
      await expect(two).toBeFocused();
    });

    test('a tile pointed at is counted beside the two of the text', async ({
      page,
    }) => {
      await read(page);
      const trade = figure(page, 'trade');
      await trade.scrollIntoViewIfNeeded();
      await expect(trade).toContainText('The tile in row 9, column 9');
      await trade.locator('[data-index="40"]').hover();
      await expect(trade).toContainText('The tile in row 5, column 5');
      await expect(trade).not.toContainText('The tile in row 9, column 9');
      // It stays when the pointer goes, so that its bar can be reached.
      await trade.getByText('What opening the tile leads to').hover();
      await expect(trade).toContainText('The tile in row 5, column 5');
      // A tile of the text has its own row, and takes no other.
      await trade.locator('[data-index="23"]').hover();
      await expect(trade).toContainText('The tile in row 5, column 5');
      // An open tile has nothing to count.
      await trade.locator('[data-index="8"]').hover();
      await expect(trade).toContainText('The tile in row 5, column 5');
    });

    test('the arrows move over a board, and scroll the text from anywhere else', async ({
      page,
    }) => {
      await read(page);
      const trade = figure(page, 'trade');
      await trade.scrollIntoViewIfNeeded();
      const scrolled = (): Promise<number> =>
        text(page).evaluate((main) => main.scrollTop);
      // One stop for Tab on the board, at the first tile the text names.
      await expect(trade.locator('[data-index][tabindex="0"]')).toHaveCount(1);
      await trade.locator('[data-index="33"]').focus();
      const before = await scrolled();
      await page.keyboard.press('ArrowDown');
      await expect(trade.locator('[data-index="42"]')).toBeFocused();
      await page.keyboard.press('ArrowLeft');
      await expect(trade.locator('[data-index="41"]')).toBeFocused();
      expect(await scrolled()).toBe(before);
      // The tile the keyboard is on is counted, as one pointed at is.
      await expect(trade).toContainText('The tile in row 5, column 6');
      // No key of the game reaches a figure: nothing opens, nothing is lit.
      for (const key of ['Space', 'Enter', 'f', '0']) {
        await page.keyboard.press(key);
      }
      await expect(trade.locator('[data-index="41"]')).toHaveAccessibleName(
        /closed/,
      );
      await expect(trade.locator('.tile.hint')).toHaveCount(0);
      await expect(trade.locator('[aria-label$=", flagged"]')).toHaveCount(0);
    });

    test('the two views of one position mark the same tile', async ({
      page,
    }) => {
      await read(page);
      const chances = figure(page, 'app-chances');
      const scores = figure(page, 'app-scores');
      await chances.scrollIntoViewIfNeeded();
      // With Chances the hint is A, the least likely mine; with Scores B.
      await expect(chances.locator('.tile.hint')).toHaveAttribute(
        'data-index',
        '33',
      );
      await expect(scores.locator('.tile.hint')).toHaveAttribute(
        'data-index',
        '23',
      );
      await expect(chances.locator('.tile.hint')).toHaveText('8');
      await expect(scores.locator('.tile.hint')).toHaveText('9');
      await expect(scores.locator('[data-index="33"]')).toHaveAccessibleName(
        /risk 11%/,
      );
      await expect(chances).toContainText('The hint (yellow) is tile A');
      await expect(scores).toContainText('The hint (yellow) is tile B');

      await chances.locator('[data-index="33"]').hover();
      await expect(chances).toContainText('Tile A: a mine in 7.9%');
      await expect(scores).toContainText(
        'Tile A: risk 11.5 = 0.9 × 7.9 (a mine) + 0.1 × 43.8',
      );
      await expect(chances.locator('.ring')).toHaveCount(1);
      await expect(scores.locator('.ring')).toHaveCount(1);
    });

    test('a layout is laid on the position, and a tile shown in every layout', async ({
      page,
    }) => {
      await read(page);
      const end = figure(page, 'endgame');
      await end.scrollIntoViewIfNeeded();
      const position = end.getByRole('group', { name: 'The position' });
      const layouts = end.getByRole('img', { name: /^Layout \d of 5/ });
      await expect(layouts).toHaveCount(5);
      await expect(position.locator('[aria-label$=", mine"]')).toHaveCount(0);

      await layouts.nth(3).hover();
      await expect(end).toContainText('Layout 4 of the 5');
      await expect(position.locator('[aria-label$=", mine"]')).toHaveCount(4);
      await end.getByText('The position', { exact: true }).hover();
      await expect(position.locator('[aria-label$=", mine"]')).toHaveCount(0);

      // B is a mine in two of the five, and shows a 1 or a 2 in the rest.
      await position.locator('[data-index="8"]').hover();
      await expect(end).toContainText(
        'B: a mine in 2, shows 1 in 1, shows 2 in 2',
      );
      await expect(end.locator('.layout .tile.exploded')).toHaveCount(2);
    });

    test('the neighbours of any tile of a patch are counted', async ({
      page,
    }) => {
      await read(page);
      const first = figure(page, 'first-click');
      await first.scrollIntoViewIfNeeded();
      const corner = first.getByRole('group', {
        name: 'A corner of the board',
      });
      await expect(first).toContainText('49.8%');
      await expect(first).not.toContainText('this tile');
      await corner.locator('[data-index="6"]').hover();
      // One step in from both walls a tile has all eight.
      await expect(first).toContainText('this tile: 8 neighbours');
      await expect(first).not.toContainText('49.8%');
      await corner.locator('[data-index="1"]').hover();
      await expect(first).toContainText('this tile: 5 neighbours');
      await first.getByText('A corner', { exact: true }).hover();
      await expect(first).toContainText('49.8%');
      await expect(first).not.toContainText('this tile');
    });
  });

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

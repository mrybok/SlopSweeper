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

/** What the ring of a figure's board has for a style on a tile. */
const on = (row: number, column: number): RegExp =>
  new RegExp(`grid-area: ${row} / ${column};`);

/** Opens the app on the text, at a section of it or at its top. */
async function read(page: Page, section = ''): Promise<void> {
  await page.goto(`./#heuristics${section === '' ? '' : `/${section}`}`);
  await expect(heading(page, TITLE)).toBeAttached();
}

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
    // By its whole name: a rule of the text's first chart names the hint too.
    const hint = page.getByRole('button', { name: 'Hint', exact: true });
    await expect(hint).toBeDisabled();
    // Open the safe tiles, a new game, a hint, go to the hinted tile.
    for (const key of ['0', 'Shift+N', 'Enter', 't']) {
      await page.keyboard.press(key);
    }

    await inBar(page, 'Back to the game').click();
    await expectBoard(page, game);
    await expect(page.locator(HINTED)).toHaveCount(0);
    await expect(page.getByTitle(NOT_COUNTED)).toHaveCount(0);
    await expect(hint).toBeEnabled();
  });

  test('scrolls by the keyboard as soon as it shows', async ({ page }) => {
    await start(page);
    await inBar(page, TITLE).click();
    await expect(heading(page, TITLE)).toBeVisible();
    await expect(text(page)).toBeFocused();
    // Its figures are drawn a moment later, and its end is further down
    // from then.
    await expect(text(page).locator('[data-figure] figure')).toHaveCount(9);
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

  test.describe('the figures the app draws itself', () => {
    test('stand where the pictures do, each with what it shows', async ({
      page,
    }) => {
      await read(page);
      // No picture of the text is shown as a file: the app draws them all.
      await expect(text(page).locator('img')).toHaveCount(0);
      const names = await text(page)
        .locator('[data-figure]')
        .evaluateAll((all) =>
          all.map((one) => (one as HTMLElement).dataset.figure),
        );
      expect(names).toEqual([
        'ladder',
        'first-click',
        'lookahead',
        'endgame',
        'trade',
        'app-chances',
        'app-scores',
        'weights',
        'hint-flow',
      ]);
      for (const name of names) {
        // Drawn, and named for a screen reader by what the picture says.
        const drawn = figure(page, name!).getByRole('figure');
        await expect(drawn).toBeVisible();
        expect(
          (await drawn.getAttribute('aria-label'))!.length,
        ).toBeGreaterThan(40);
        // All but the two charts are made of the game's tiles.
        if (name === 'ladder' || name === 'weights') continue;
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
      await expect(trade).toContainText('0.875 × 92.1 + 0.125 × 56.2 = 87.6');
      await expect(trade).toContainText('0.875 × 90.9 + 0.125 × 90.9 = 90.9');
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

    test('the ring is on the tile pointed at, on the board or by its row', async ({
      page,
    }) => {
      await read(page);
      const trade = figure(page, 'trade');
      await trade.scrollIntoViewIfNeeded();
      const ring = trade.locator('.ring');
      // With nothing pointed at, the tile of the third row: it has no
      // letter to be found by.
      await expect(ring).toHaveAttribute('style', on(9, 9));
      // A is in row 4, column 7, and B in row 3, column 6.
      await trade.locator('[data-index="33"]').hover();
      await expect(ring).toHaveAttribute('style', on(4, 7));
      await trade.locator('[data-index="23"]').hover();
      await expect(ring).toHaveAttribute('style', on(3, 6));
      await trade.getByText('Tile A', { exact: true }).hover();
      await expect(ring).toHaveAttribute('style', on(4, 7));
      await trade.getByText('What opening the tile leads to').hover();
      await expect(ring).toHaveAttribute('style', on(9, 9));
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
        /risk 12%/,
      );
      await expect(chances).toContainText('The hint (yellow) is tile A');
      await expect(scores).toContainText('The hint (yellow) is tile B');

      await chances.locator('[data-index="33"]').hover();
      await expect(chances).toContainText('Tile A: a mine in 7.9%');
      await expect(scores).toContainText(
        'Tile A: risk 12.4 = 0.875 × 7.9 (a mine) + 0.125 × 43.8',
      );
      await expect(chances.locator('.ring')).toHaveCount(1);
      await expect(scores.locator('.ring')).toHaveCount(1);
    });

    test('the slider under the view with the risk moves its figures and its hint', async ({
      page,
    }) => {
      await read(page);
      const chances = figure(page, 'app-chances');
      const scores = figure(page, 'app-scores');
      await scores.scrollIntoViewIfNeeded();
      const slider = scores.getByRole('slider');
      // As in the game: its value is the share of progress.
      await expect(slider).toHaveValue('12.5');
      await expect(scores).toContainText('Safety 87.5%');
      await expect(scores.locator('.tile.hint')).toHaveAttribute(
        'data-index',
        '23',
      );

      // With all the weight on safety the risk is the chance of a mine,
      // and the hint is where the other view has it.
      await slider.fill('0');
      await expect(scores).toContainText('Safety 100%');
      await expect(scores).toContainText('Progress 0%');
      await expect(scores.locator('.tile.hint')).toHaveAttribute(
        'data-index',
        '33',
      );
      await expect(scores.locator('.tile.hint')).toHaveText('8');
      await expect(chances.locator('.tile.hint')).toHaveAttribute(
        'data-index',
        '33',
      );
      await scores.locator('[data-index="23"]').hover();
      await expect(scores).toContainText('Tile B: risk 9.1 = 1 × 9.1');

      // The more weight on progress, the more the two tiles are apart.
      await slider.fill('50');
      await expect(scores).toContainText('Tile B: risk 9.1 = 0.5 × 9.1');
      await expect(scores.locator('.tile.hint')).toHaveAttribute(
        'data-index',
        '23',
      );
      // The other view has no weights: it keeps to the chance of a mine.
      await expect(chances.locator('.tile.hint')).toHaveAttribute(
        'data-index',
        '33',
      );
      await expect(chances.getByRole('slider')).toHaveCount(0);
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
      const column = first.locator('.panel').first();
      await expect(column).toContainText('A corner');
      await expect(column).toContainText('row 1, column 1 · 3 neighbours');
      await expect(column).toContainText('49.8%');
      await expect(column).toContainText('15.8 tiles');
      await expect(column).toContainText('43.8% of games won');

      // One step in from both walls a tile has all eight, and the column
      // is about a first click there under both rules.
      await corner.locator('[data-index="6"]').hover();
      await expect(column).toContainText('Inside the board');
      await expect(column).not.toContainText('A corner');
      await expect(column).toContainText('row 2, column 2 · 8 neighbours');
      await expect(column).toContainText('15.4%');
      await expect(column).not.toContainText('15.8 tiles');
      await expect(column).toContainText('about 34% of games won');
      await expect(column).toContainText('about 48% of games won');

      await corner.locator('[data-index="1"]').hover();
      await expect(column).toContainText('On a side');
      await expect(column).toContainText('row 1, column 2 · 5 neighbours');
      await expect(column).toContainText('31.3%');
      await expect(column).toContainText('about 46% of games won');

      // The other patches are where they are on the expert board.
      await first
        .getByRole('group', { name: 'The middle of the board of the board' })
        .locator('[data-index="13"]')
        .hover();
      await expect(first.locator('.panel').nth(2)).toContainText(
        'row 9, column 17 · 8 neighbours',
      );

      await first.getByText('Point at any tile of a patch').hover();
      await expect(column).toContainText('A corner');
      await expect(column).toContainText('49.8%');
      await expect(column).toContainText('15.8 tiles');
    });

    test('a rule of the first chart says what it added', async ({ page }) => {
      await read(page);
      const ladder = figure(page, 'ladder');
      await expect(ladder).toContainText('40.6%');
      await expect(ladder).toContainText('52.7%');
      const rules = ladder.getByRole('button');
      await expect(rules).toHaveCount(6);
      // What a rule added is said in the line under the chart.
      const said = ladder.locator('.detail');
      await expect(said).toContainText('Point at a rule');

      await rules.nth(3).hover();
      await expect(said).toContainText(
        'Over the rule above it: +1.7 points (1.4 to 2.0) with a safe tile, and +2.1 points (1.8 to 2.4) with a safe area.',
      );
      await expect(ladder.locator('.rung.lit')).toHaveCount(1);
      // The keyboard and a tap point as well.
      await rules.nth(2).focus();
      await ladder.getByText('Expert games won (16×30').hover();
      await expect(said).toContainText(
        '−0.1 points (−0.4 to +0.1) with a safe area',
      );
      await expect(rules.nth(2)).toHaveAccessibleName(
        /fewest neighbours\s*: 37\.9% with a safe tile, 49\.2% with a safe area/,
      );
    });

    test('a weight pointed at is marked in both charts of the weights', async ({
      page,
    }) => {
      await read(page);
      const weights = figure(page, 'weights');
      await weights.scrollIntoViewIfNeeded();
      const charts = weights.locator('.chart');
      await expect(charts).toHaveCount(2);
      // With none pointed at, the weight the hint plays at.
      for (const chart of await charts.all()) {
        await expect(chart).toContainText('87.5% safety');
        await expect(chart).toContainText('7 to 1');
        await expect(chart).toContainText('the weight the hint plays at');
      }
      await expect(charts.first()).toContainText('+0.39 (+0.34 to +0.44)');
      await expect(charts.nth(1)).toContainText('+0.24 (+0.19 to +0.29)');

      await charts.first().locator('[data-safety="66.7"]').hover();
      await expect(charts.first()).toContainText('66.7% safety');
      await expect(charts.first()).toContainText('−0.28 (−0.35 to −0.22)');
      await expect(charts.nth(1)).toContainText('66.7% safety');
      await expect(charts.nth(1)).toContainText('−0.40 (−0.46 to −0.33)');
      await expect(weights.locator('.stop.lit')).toHaveCount(2);

      // The weights stand side by side, a slot each: as far from 90% to 95%
      // as from 88.9% to 90%.
      const middle = async (safety: string): Promise<number> => {
        const box = await charts
          .first()
          .locator(`[data-safety="${safety}"]`)
          .boundingBox();
        return box!.x + box!.width / 2;
      };
      const step = (await middle('90')) - (await middle('88.9'));
      expect(step).toBeGreaterThan(10);
      expect((await middle('95')) - (await middle('90'))).toBeCloseTo(step, 0);
      expect((await middle('66.7')) - (await middle('50'))).toBeCloseTo(
        step,
        0,
      );

      // One stop for Tab in a chart, and the arrows move along the weights.
      await weights.getByText('Games won against').hover();
      await expect(
        charts.first().locator('.stop[tabindex="0"]'),
      ).toHaveAttribute('data-safety', '87.5');
      await charts.first().locator('[data-safety="90"]').focus();
      await page.keyboard.press('ArrowRight');
      await expect(charts.first().locator('[data-safety="95"]')).toBeFocused();
      await expect(charts.nth(1)).toContainText('+0.17 (+0.14 to +0.21)');
      await page.keyboard.press('ArrowRight');
      await expect(charts.first().locator('[data-safety="95"]')).toBeFocused();
    });

    test('a step of the hint shows a position that it decides', async ({
      page,
    }) => {
      await read(page);
      const flow = figure(page, 'hint-flow');
      await flow.scrollIntoViewIfNeeded();
      // By their class: the tiles of its board are buttons as well.
      const steps = flow.locator('.step');
      await expect(steps).toHaveCount(4);
      // An untouched board to begin with: the hint is a corner.
      await expect(steps.first()).toHaveAttribute('aria-pressed', 'true');
      await expect(flow.locator('[data-index]')).toHaveCount(81);
      await expect(flow.locator('.tile.hint')).toHaveAttribute(
        'data-index',
        '0',
      );
      await expect(flow).toContainText('12.3% of the layouts');

      await steps.nth(1).hover();
      await expect(flow).toContainText('The solver proves 3 tiles safe');
      await expect(flow.locator('.tile.hint')).toHaveAttribute(
        'data-index',
        '36',
      );
      await expect(flow.locator('.tile.safe')).toHaveCount(3);

      // It stays when the pointer goes, and the keyboard chooses as well.
      await flow.getByText('A game with tiles proven safe').hover();
      await expect(steps.nth(1)).toHaveAttribute('aria-pressed', 'true');
      await steps.nth(2).focus();
      await expect(flow.locator('[data-index]')).toHaveCount(16);
      await expect(flow).toContainText('5 layouts fit');
      await expect(flow).toContainText('it wins 3 of the 5');
      await expect(flow.locator('.tile.hint')).toHaveAttribute(
        'data-index',
        '8',
      );
      await steps.nth(3).focus();
      await expect(flow).toContainText('267,096,186 layouts fit');
      await expect(flow.locator('.tile.hint')).toHaveAttribute(
        'data-index',
        '23',
      );
      // The board is only looked at: no tile of it can be reached.
      await expect(flow.locator('[data-index][tabindex="0"]')).toHaveCount(1);
      await page.keyboard.press('Tab');
      await expect(flow.locator('[data-index]:focus')).toHaveCount(0);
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
    // Drawn a moment after the text shows, each in the place of a picture.
    await expect(text(page).locator('[data-figure] figure')).toHaveCount(9);
    const figures = await text(page).locator('[data-figure]').all();
    for (const one of figures) {
      await one.scrollIntoViewIfNeeded();
      const box = (await one.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(320);
      expect(box.width).toBeGreaterThan(100);
      // Nothing in a figure is wider than the figure.
      expect(
        await one.evaluate((card) => card.scrollWidth <= card.clientWidth),
      ).toBe(true);
    }
  });
});

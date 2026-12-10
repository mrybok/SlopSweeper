import { toView } from '../src/core/game';
import { hintTiles } from '../src/core/policy/hint';
import { solve } from '../src/core/solver';
import {
  expect,
  expectBoard,
  FIRST,
  HINTED,
  minesOf,
  opened,
  openPanel,
  SEED,
  settingsPanel,
  start,
  test,
  tile,
} from './helpers';

const game = opened(SEED);

test.describe('how to play', () => {
  test('the help button opens the instructions, and they close again', async ({
    page,
  }) => {
    await start(page);
    const button = page.getByRole('button', { name: 'How to play' });
    const dialog = page.getByRole('dialog', { name: 'How to play' });
    await expect(dialog).toHaveCount(0);

    await button.click();
    await expect(dialog).toBeVisible();
    // Every way of steering the game is on it.
    for (const text of [
      'Space',
      'Right click',
      'Long press',
      'Double click',
      'Double tap',
      'Enter',
      'Tab',
      'Arrow keys',
      'Home',
      'Page Down',
      'Shift',
      'is not counted',
      'Show or hide the settings',
      'Hints only',
      'Chances',
      'Scores',
      'Best times',
    ]) {
      await expect(dialog).toContainText(text);
    }

    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(button).toBeFocused();

    await button.click();
    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).toHaveCount(0);

    // A click beside the sheet, on the backdrop, closes it too.
    await button.click();
    await expect(dialog).toBeVisible();
    await page.mouse.click(5, page.viewportSize()!.height - 5);
    await expect(dialog).toHaveCount(0);
  });

  test('H shows the instructions and puts them away, and the focus comes back', async ({
    page,
  }) => {
    await start(page, { assist: 'off' });
    const dialog = page.getByRole('dialog', { name: 'How to play' });
    await tile(page, FIRST).click();
    await expect(tile(page, FIRST)).toBeFocused();

    await page.keyboard.press('h');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('h');
    await expect(dialog).toHaveCount(0);
    await expect(tile(page, FIRST)).toBeFocused();
    await expectBoard(page, game);

    // A capital is the same key, and Escape closes what H opened.
    await page.keyboard.press('Shift+H');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(tile(page, FIRST)).toBeFocused();

    // With Ctrl held the key is the browser's.
    await page.keyboard.press('Control+h');
    await expect(dialog).toHaveCount(0);

    // Over the text on the solver as well, where the button works too.
    await page.keyboard.press('b');
    await expect(page.getByRole('main')).toBeVisible();
    await page.keyboard.press('h');
    await expect(dialog).toBeVisible();
  });

  test('the instructions fit a small screen and scroll', async ({ page }) => {
    await start(page);
    await page.setViewportSize({ width: 320, height: 480 });
    await page.getByRole('button', { name: 'How to play' }).click();
    const dialog = page.getByRole('dialog', { name: 'How to play' });
    const box = (await dialog.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    expect(box.y + box.height).toBeLessThanOrEqual(480);

    const last = dialog.getByText('lost at 59:59');
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
    await expect(
      dialog.getByRole('button', { name: 'Close' }),
    ).toBeInViewport();
  });

  test('keys pressed in the instructions do not reach the game', async ({
    page,
  }) => {
    await start(page, { assist: 'hints' });
    await tile(page, FIRST).click();
    await expectBoard(page, game);
    await page.getByRole('button', { name: 'How to play' }).click();
    await page
      .getByRole('dialog', { name: 'How to play' })
      .getByText('Open every tile')
      .click();
    await page.keyboard.press('Enter');
    await page.keyboard.press('0');
    await page.keyboard.press('k');
    await page.keyboard.press('Shift+N');
    await page.keyboard.press('m');
    await page.keyboard.press('b');
    await expect(tile(page, 80)).not.toBeFocused();
    await expect(settingsPanel(page)).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(page.locator(HINTED)).toHaveCount(0);
    await expectBoard(page, game);
  });
});

test.describe('the hint button', () => {
  test('points at a tile of the hint rule, like Enter', async ({ page }) => {
    await start(page, { assist: 'hints' });
    const button = page.getByRole('button', { name: 'Hint' });
    await tile(page, FIRST).click();
    await expectBoard(page, game);

    await button.click();
    await expect(page.locator(HINTED)).toHaveCount(1);
    const index = Number(await page.locator(HINTED).getAttribute('data-index'));
    // Not always a tile with the lowest percentage, so the rule itself is
    // asked.
    expect(hintTiles(toView(game), solve(toView(game)))).toContain(index);
    await expectBoard(page, game);
  });

  test('is unavailable with solver help off and once the game is over', async ({
    page,
  }) => {
    await start(page, { assist: 'off' });
    // Exactly: with the panel open there is a "Hints only" as well.
    const button = page.getByRole('button', { name: 'Hint', exact: true });
    await expect(button).toBeDisabled();

    await openPanel(page);
    await settingsPanel(page)
      .getByRole('button', { name: 'Hints only' })
      .click();
    await expect(button).toBeEnabled();

    await tile(page, FIRST).click({ force: true });
    await tile(page, minesOf(game)[0]!).click({ force: true });
    await expect(page.getByRole('dialog')).toContainText('Game over');
    await expect(button).toBeDisabled();
  });

  test('the buttons explain themselves on hover', async ({ page }) => {
    await start(page);
    await expect(page.getByRole('button', { name: 'Hint' })).toHaveAttribute(
      'title',
      /Enter/,
    );
    await openPanel(page);
    const panel = settingsPanel(page);
    await expect(panel.getByRole('button', { name: 'Easy' })).toHaveAttribute(
      'title',
      '9 × 9, 10 mines',
    );
    await expect(
      panel.getByRole('button', { name: 'Difficult' }),
    ).toHaveAttribute('title', '16 × 30, 99 mines');
    for (const level of ['Off', 'Hints only', 'Chances', 'Scores']) {
      await expect(
        panel.getByRole('button', { name: level, exact: true }),
      ).toHaveAttribute('title', /\w/);
    }
  });
});

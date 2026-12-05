import { toView } from '../src/core/game';
import { hintTiles } from '../src/core/policy/hint';
import { solve } from '../src/core/solver';
import { CLOSED } from '../src/core/types';
import {
  expect,
  expectBoard,
  FIRST,
  hoverPanelOpen,
  minesOf,
  modePanel,
  opened,
  SEED,
  start,
  test,
  tile,
} from './helpers';

const game = opened(SEED);
const hinted = '[data-index][style*="rgb(0, 0, 255)"]';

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
      'Auto-flag',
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
    await start(page, { assist: 'percentages' });
    await tile(page, FIRST).click();
    await expect(page.locator('.chance').first()).toBeVisible();
    await page.getByRole('button', { name: 'How to play' }).click();
    await page
      .getByRole('dialog', { name: 'How to play' })
      .getByText('Open every tile')
      .click();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await expect(page.locator(hinted)).toHaveCount(0);
    await expectBoard(page, game);
  });
});

test.describe('the hint button', () => {
  test('points at the safest tile, like Enter', async ({ page }) => {
    await start(page, { assist: 'percentages' });
    const button = page.getByRole('button', { name: 'Hint' });
    await tile(page, FIRST).click();
    await expect(page.locator('.chance').first()).toBeVisible();

    await button.click();
    await expect(page.locator(hinted)).toHaveCount(1);
    const index = Number(await page.locator(hinted).getAttribute('data-index'));
    const { probabilities } = solve(toView(game));
    const cells = toView(game).cells;
    const lowest = Math.min(
      ...[...cells.keys()]
        .filter((i) => cells[i] === CLOSED)
        .map((i) => probabilities[i]!),
    );
    // This early in a game the hint is one of the least likely mines.
    expect(probabilities[index]).toBe(lowest);
    // And of the tiles that share the lowest, one the lookahead rates best.
    expect(hintTiles(toView(game), solve(toView(game)))).toContain(index);
    await expectBoard(page, game);
  });

  test('is unavailable with solver help off and once the game is over', async ({
    page,
  }) => {
    await start(page, { assist: 'off' });
    const button = page.getByRole('button', { name: 'Hint' });
    await expect(button).toBeDisabled();

    await hoverPanelOpen(page);
    await modePanel(page).getByRole('button', { name: 'Shading' }).click();
    await expect(button).toBeEnabled();

    await tile(page, FIRST).click({ force: true });
    await tile(page, minesOf(game)[0]!).click({ force: true });
    await expect(page.getByRole('dialog')).toContainText('GAME OVER');
    await expect(button).toBeDisabled();
  });

  test('the buttons explain themselves on hover', async ({ page }) => {
    await start(page);
    await expect(page.getByRole('button', { name: 'Hint' })).toHaveAttribute(
      'title',
      /Enter/,
    );
    await hoverPanelOpen(page);
    const panel = modePanel(page);
    await expect(panel.getByRole('button', { name: 'EASY' })).toHaveAttribute(
      'title',
      '9 × 9, 10 mines',
    );
    await expect(
      panel.getByRole('button', { name: 'DIFFICULT' }),
    ).toHaveAttribute('title', '16 × 30, 99 mines');
    for (const level of ['Off', 'Shading', 'Percentages', 'Auto-flag']) {
      await expect(
        panel.getByRole('button', { name: level, exact: true }),
      ).toHaveAttribute('title', /\w/);
    }
  });
});

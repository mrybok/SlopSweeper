import { AxeBuilder } from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import {
  expect,
  expectBoard,
  FIRST,
  GUESS_SEED,
  HINTED,
  minesOf,
  opened,
  openPanel,
  resultModal,
  SEED,
  settingsPanel,
  start,
  test,
  tile,
  win,
} from './helpers';
import type { Assist } from './helpers';

// Every state of the page, in both themes, goes through axe: contrast, names,
// roles and the rest of what a machine can check of WCAG 2.1 at levels A and
// AA. That is a part of accessibility, not the whole: whether the names make
// sense and the keyboard is pleasant to use takes a person.

const RULES = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

/** Fails with every rule the page breaks, and the elements that break it. */
async function expectAccessible(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(RULES)
    .analyze();
  const found = violations.flatMap((violation) =>
    violation.nodes.map(
      (node) =>
        `${violation.id}: ${node.target.join(' ')} (${node.failureSummary?.replaceAll(/\s+/g, ' ') ?? violation.help})`,
    ),
  );
  expect(found).toEqual([]);
}

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`what axe finds, ${scheme} theme`, () => {
    test.use({ colorScheme: scheme });

    for (const assist of ['off', 'hints', 'chances', 'full'] as const) {
      test(`a game with solver help at "${assist}"`, async ({ page }) => {
        await playing(page, assist);
        await expectAccessible(page);
      });
    }

    test('the settings', async ({ page }) => {
      await playing(page, 'full');
      await openPanel(page);
      await expectAccessible(page);
    });

    test('the question before all records go', async ({ page }) => {
      await playing(page, 'full');
      await openPanel(page);
      await settingsPanel(page)
        .getByRole('button', { name: 'Reset all records' })
        .click();
      await expect(page.getByRole('alertdialog')).toBeVisible();
      await expectAccessible(page);
    });

    test('how to play', async ({ page }) => {
      await playing(page, 'full');
      await page.getByRole('button', { name: 'How to play' }).click();
      await expect(
        page.getByRole('dialog', { name: 'How to play' }),
      ).toBeVisible();
      await expectAccessible(page);
    });

    test('a game lost, and its board afterwards', async ({ page }) => {
      await start(page, { assist: 'off' });
      await tile(page, FIRST).click();
      const game = opened(SEED);
      await expectBoard(page, game);
      await tile(page, minesOf(game)[0]!).click();
      await expect(resultModal(page)).toBeVisible();
      await expectAccessible(page);

      // Put aside, the result is a strip under the board it lay over.
      await page.getByRole('button', { name: 'View board' }).click();
      await expect(
        page.getByRole('button', { name: 'Result', exact: true }),
      ).toBeVisible();
      await expectAccessible(page);
    });

    test('a game won', async ({ page }) => {
      await start(page, { assist: 'off' });
      await tile(page, FIRST).click();
      await win(page, opened(SEED));
      await expect(resultModal(page)).toBeVisible();
      await expectAccessible(page);
    });

    // On a narrow screen its tables and its code scroll sideways, which is
    // a thing of its own to get right.
    for (const width of [1280, 390]) {
      test(`the text on how the solver guesses, ${width} wide`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.goto('./#heuristics');
        await expect(
          page.getByRole('heading', { name: 'How the solver guesses' }),
        ).toBeVisible();
        // Its figures are drawn a moment after the text shows.
        await expect(page.locator('[data-figure] figure')).toHaveCount(9);
        await expectAccessible(page);
      });
    }
  });
}

/**
 * A game after its first click, at a position that needs a guess, so that
 * the tiles show figures in every shade; with a hint showing where the level
 * of help has one.
 */
async function playing(page: Page, assist: Assist): Promise<void> {
  await start(page, { seed: GUESS_SEED, assist });
  await tile(page, FIRST).click();
  await expect(tile(page, FIRST)).toHaveAttribute('aria-label', /open/);
  if (assist === 'off') return;
  await page.getByRole('button', { name: 'Hint', exact: true }).click();
  await expect(page.locator(HINTED)).toHaveCount(1);
}

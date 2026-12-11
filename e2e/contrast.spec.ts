import { AxeBuilder } from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import {
  contrastOf,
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
} from './helpers';

// A device can ask a page for more contrast in two ways, and the page
// answers both in either theme (`src/app.css`). With `prefers-contrast: more`
// it keeps its own colours and strengthens them: these tests measure that.
// With a contrast theme (`forced-colors`, Windows' "Contrast themes") the
// browser paints the page in the theme's few colours and drops every ground
// the page gave, shadows and gradients too: these tests check that what the
// page said by a fill alone is still said.

/** A game after its first click, at a position that needs a guess, hinted. */
async function playing(page: Page): Promise<void> {
  await start(page, { seed: GUESS_SEED });
  await tile(page, FIRST).click();
  await expect(tile(page, FIRST)).toHaveAttribute('aria-label', /open/);
  await page.getByRole('button', { name: 'Hint', exact: true }).click();
  await expect(page.locator(HINTED)).toHaveCount(1);
}

/** The text on the solver, with its figures drawn. */
async function reading(page: Page): Promise<void> {
  await page.goto('./#heuristics');
  await expect(
    page.getByRole('heading', { name: 'How the solver guesses' }),
  ).toBeVisible();
  await expect(page.locator('[data-figure] figure')).toHaveCount(9);
}

const figure = (page: Page, name: string): Locator =>
  page.locator(`.figure[data-figure="${name}"]`);

/**
 * Fails with every text that stands out less than WCAG asks at its highest
 * level (AAA): 7 to 1, and 4.5 to 1 for large text.
 */
async function expectEnhancedContrast(page: Page): Promise<void> {
  // A panel or a dialog fades in, and halfway there its text is paler than
  // it will be. The glow of the hinted tile never ends, and is not waited
  // for.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter(
          (animation) =>
            animation.effect?.getComputedTiming().endTime !== Infinity,
        )
        .map((animation) => animation.finished),
    ),
  );
  const { violations } = await new AxeBuilder({ page })
    .withRules(['color-contrast-enhanced'])
    .analyze();
  const found = violations.flatMap((violation) =>
    violation.nodes.map(
      (node) =>
        `${node.target.join(' ')} (${node.failureSummary?.replaceAll(/\s+/g, ' ') ?? violation.help})`,
    ),
  );
  expect(found).toEqual([]);
}

/** The sides of an element whose line stands out from the page's ground. */
const sides = (patch: Locator): Promise<string[]> =>
  patch.evaluate((element) => {
    const style = getComputedStyle(element);
    const ground = getComputedStyle(document.body).backgroundColor;
    return (['Top', 'Right', 'Bottom', 'Left'] as const).filter(
      (side) => style[`border${side}Color`] !== ground,
    );
  });

/** The ground an element is painted with, as the browser computes it. */
const groundOf = (locator: Locator): Promise<string> =>
  locator.evaluate((element) => getComputedStyle(element).backgroundColor);

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`more contrast asked for, ${scheme} theme`, () => {
    test.use({ colorScheme: scheme, contrast: 'more' });

    test('a game, its settings and the instructions', async ({ page }) => {
      await playing(page);
      await expectEnhancedContrast(page);

      await openPanel(page);
      await expectEnhancedContrast(page);
      await settingsPanel(page)
        .getByRole('button', { name: 'Reset all records' })
        .click();
      await expect(page.getByRole('alertdialog')).toBeVisible();
      await expectEnhancedContrast(page);
      // Escape and not "Cancel": an answer by the pointer so soon after the
      // question is taken for a slip.
      await page.keyboard.press('Escape');
      await expect(page.getByRole('alertdialog')).toBeHidden();
      await page.keyboard.press('m');
      await expect(settingsPanel(page)).toBeHidden();

      await page.getByRole('button', { name: 'How to play' }).click();
      await expect(
        page.getByRole('dialog', { name: 'How to play' }),
      ).toBeVisible();
      await expectEnhancedContrast(page);
    });

    test('a game lost, and its board afterwards', async ({ page }) => {
      await start(page, { assist: 'off' });
      await tile(page, FIRST).click();
      const game = opened(SEED);
      await expectBoard(page, game);
      await tile(page, minesOf(game)[0]!).click();
      await expect(resultModal(page)).toBeVisible();
      await expectEnhancedContrast(page);

      await page.getByRole('button', { name: 'View board' }).click();
      await expect(
        page.getByRole('button', { name: 'Result', exact: true }),
      ).toBeVisible();
      await expectEnhancedContrast(page);
    });

    test('the text on how the solver guesses', async ({ page }) => {
      await reading(page);
      await expectEnhancedContrast(page);
    });

    test('the figure of a closed tile, on every shade', async ({ page }) => {
      await playing(page);
      // One tile is given every risk in turn: its shade is made in the
      // styles from the number in `--risk`.
      const rated = page.locator('.tile.rated:has(.chance):not(.hint)').first();
      for (let risk = 0; risk <= 100; risk += 5) {
        await rated.evaluate(
          (element, to) =>
            (element as HTMLElement).style.setProperty('--risk', to),
          String(risk / 100),
        );
        expect(await contrastOf(rated), `risk ${risk}%`).toBeGreaterThan(7);
      }
      expect(await contrastOf(page.locator(HINTED))).toBeGreaterThan(7);
    });
  });

  test.describe(`a contrast theme of the device, ${scheme}`, () => {
    test.use({ colorScheme: scheme, forcedColors: 'active' });

    test('the hinted tile is filled as no other tile is', async ({ page }) => {
      await playing(page);
      const hinted = await groundOf(page.locator(HINTED));
      const others = await page
        .locator(`.tile.closed:not(.hint)`)
        .evaluateAll((all) => [
          ...new Set(all.map((one) => getComputedStyle(one).backgroundColor)),
        ]);
      // No tile is shaded by its risk: its figure says it.
      expect(others).toHaveLength(1);
      expect(hinted).not.toBe(others[0]);
      expect(await contrastOf(page.locator(HINTED))).toBeGreaterThan(4.5);
    });

    test('the mine that went off is filled', async ({ page }) => {
      await start(page, { assist: 'off' });
      await tile(page, FIRST).click();
      const game = opened(SEED);
      await expectBoard(page, game);
      const [first, second] = minesOf(game);
      await tile(page, first!).click();
      await expect(resultModal(page)).toBeVisible();
      await page.getByRole('button', { name: 'View board' }).click();
      expect(await groundOf(tile(page, first!))).not.toBe(
        await groundOf(tile(page, second!)),
      );
      expect(await contrastOf(tile(page, first!))).toBeGreaterThan(4.5);
    });

    test('what is chosen in the settings is filled', async ({ page }) => {
      await start(page);
      const button = page.getByRole('button', { name: 'Settings' });
      const closed = await groundOf(button);
      await openPanel(page);
      expect(await groundOf(button)).not.toBe(closed);

      const panel = settingsPanel(page);
      for (const [chosen, other] of [
        ['Easy', 'Normal'],
        ['Safe tile', 'Safe area'],
        ['Scores', 'Chances'],
      ]) {
        const on = panel.getByRole('button', { name: chosen!, exact: true });
        const off = panel.getByRole('button', { name: other!, exact: true });
        await expect(on).toHaveAttribute('aria-pressed', 'true');
        expect(await groundOf(on), chosen).not.toBe(await groundOf(off));
        expect(await contrastOf(on), chosen).toBeGreaterThan(4.5);
      }
    });

    test('the charts keep their marks', async ({ page }) => {
      await reading(page);
      const canvas = await groundOf(page.locator('body'));

      // The bars of the two rules of the first click, each its own.
      const ladder = figure(page, 'ladder');
      const tileBar = await groundOf(ladder.locator('.bar.tile').first());
      const areaBar = await groundOf(ladder.locator('.bar.area').first());
      expect(tileBar).not.toBe(canvas);
      expect(areaBar).not.toBe(canvas);
      expect(tileBar).not.toBe(areaBar);
      // A rule pointed at has its bars split, which a gradient draws.
      await ladder.locator('.rung').nth(3).hover();
      const split = ladder.locator('.rung.lit .bar').first();
      expect(
        await split.evaluate((bar) => getComputedStyle(bar).backgroundImage),
      ).toContain('linear-gradient');

      // The weights: a disc and its interval for each.
      const weights = figure(page, 'weights');
      for (const mark of ['.plot .point', '.whisker']) {
        const marks = weights.locator(mark);
        expect(await marks.count()).toBeGreaterThan(0);
        expect(await groundOf(marks.first()), mark).not.toBe(canvas);
      }

      // What opening a tile leads to: three kinds, three fills.
      const trade = figure(page, 'trade');
      const kinds = await Promise.all(
        ['progress', 'nothing', 'mine'].map((kind) =>
          groundOf(trade.locator(`.part.${kind}`).first()),
        ),
      );
      expect(new Set(kinds).size).toBe(3);
      for (const kind of ['progress', 'nothing', 'mine']) {
        const part = trade.locator(`.part.${kind}`).first();
        expect(await contrastOf(part), kind).toBeGreaterThan(4.5);
      }

      // Near the end: a layout won and one lost.
      const endgame = figure(page, 'endgame');
      const won = endgame.locator('.chip.won').first();
      const lost = endgame.locator('.chip.lost').first();
      expect(await groundOf(won)).not.toBe(await groundOf(lost));
      expect(await contrastOf(won)).toBeGreaterThan(4.5);
      expect(await contrastOf(lost)).toBeGreaterThan(4.5);
    });

    test('a patch of the board has a line only where a wall is', async ({
      page,
    }) => {
      await reading(page);
      const patches = figure(page, 'first-click').locator('.patch');
      await expect(patches).toHaveCount(3);
      expect(await sides(patches.nth(0))).toEqual(['Top', 'Left']);
      expect(await sides(patches.nth(1))).toEqual(['Top']);
      expect(await sides(patches.nth(2))).toEqual([]);
    });
  });
}

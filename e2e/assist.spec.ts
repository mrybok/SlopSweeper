import type { Locator, Page } from '@playwright/test';
import { toView } from '../src/core/game';
import { chanceHintTiles, hintTiles } from '../src/core/policy/hint';
import { safestTiles } from '../src/core/policy/safest';
import { progressChances } from '../src/core/policy/progress';
import { riskFigure } from '../src/core/policy/risk';
import { solve } from '../src/core/solver';
import type { SolverResult } from '../src/core/solver';
import { CLOSED } from '../src/core/types';
import type { BoardView } from '../src/core/types';
import {
  autoFlagged,
  chooseAssist,
  closePanel,
  expect,
  expectBoard,
  expectFigures,
  findSeed,
  FIRST,
  flagged,
  GUESS_SEED,
  HINTED,
  minesOf,
  opened,
  openPanel,
  resultModal,
  safetySlider,
  SEED,
  setSafety,
  settingsPanel,
  shadeOf,
  shades,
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
// With full help the mines the solver proves are flagged, and a flagged tile
// shows nothing more: the tiles with a shade and a figure are the others.
const shown = autoFlagged(game);
const rated = closed.filter((i) => !solver.mines.includes(i));

const residual = (page: Page) =>
  page.getByTitle('Chance of a mine on a tile away from every number');

const colour = (of: Locator) =>
  of.evaluate((element) => getComputedStyle(element).backgroundColor);

const expectedShades = Object.fromEntries(
  rated.map((i) => [i, shadeOf(solver.probabilities[i]!)]),
);
const noShades = Object.fromEntries(closed.map((i) => [i, '']));

test.describe('solver help', () => {
  test('full help: the page shows the figures the solver computes, and flags its mines', async ({
    page,
  }) => {
    await start(page, { safety: 100 });
    await tile(page, FIRST).click();
    await expectBoard(page, shown);

    // The figures come from the worker of the production build; `solver` was
    // computed here from the source. They must agree on every closed tile.
    for (const i of rated) {
      const percent = Math.round(solver.probabilities[i]! * 100);
      await expect(tile(page, i)).toHaveAttribute(
        'aria-label',
        new RegExp(`, closed, ${percent}% mine$`),
      );
    }
    // The figure is on every one of them, next to a number or not, once for
    // tiles side by side that share it.
    await expectFigures(
      page,
      new Map(
        rated.map((i) => [i, Math.round(solver.probabilities[i]! * 100)]),
      ),
    );
    expect(await shades(page)).toEqual(expectedShades);
    // The tiles the solver has proven safe are picked out, and no others.
    expect(solver.safe.length).toBeGreaterThan(0);
    expect(
      await page
        .locator('.tile.safe')
        .evaluateAll((elements) =>
          elements.map((element) =>
            Number((element as HTMLElement).dataset.index),
          ),
        ),
    ).toEqual(solver.safe);
    await expect(residual(page)).toHaveText(
      `${(solver.residual! * 100).toFixed(1)}%`,
    );
    expect(page.workers()).toHaveLength(1);
    expect(solver.mines.length).toBeGreaterThan(0);
    expect(await flagged(page)).toEqual(solver.mines);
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
    await expect(page.locator(HINTED)).toHaveCount(0);
  });

  test('hints only: the board shows nothing of the solver, but a hint can be had', async ({
    page,
  }) => {
    await start(page, { assist: 'hints' });
    await tile(page, FIRST).click();
    await expectBoard(page, game);
    // Give an answer time to arrive, were one going to be shown.
    await page.waitForTimeout(300);

    await expect(page.locator('.chance')).toHaveCount(0);
    await expect(page.locator('[aria-label$="% mine"]')).toHaveCount(0);
    await expect(page.locator('[aria-label*="risk"]')).toHaveCount(0);
    await expect(page.locator('.tile.safe')).toHaveCount(0);
    expect(await shades(page)).toEqual(noShades);
    await expect(residual(page)).toHaveCount(0);
    expect(await flagged(page)).toEqual([]);

    await page.keyboard.press('Enter');
    const hinted = page.locator(HINTED);
    await expect(hinted).toHaveCount(1);
    expect(hintTiles(view, solver)).toContain(
      Number(await hinted.getAttribute('data-index')),
    );
    // The hint is all there is to see: still no shade and no figure.
    await expect(page.locator('.chance')).toHaveCount(0);
    expect(await shades(page)).toEqual(noShades);
  });

  test('the level can be changed during a game and is remembered', async ({
    page,
  }) => {
    await start(page, { assist: 'off', safety: 100 });
    await tile(page, FIRST).click();
    await expectBoard(page, game);

    const hint = page.getByRole('button', { name: 'Hint' });
    await expect(hint).toBeDisabled();

    await chooseAssist(page, 'Hints only');
    await expect(hint).toBeEnabled();
    await page.waitForTimeout(300);
    expect(await shades(page)).toEqual(noShades);
    await expect(page.locator('.chance')).toHaveCount(0);
    expect(await flagged(page)).toEqual([]);

    // The chances of a mine on the tiles, and the mines flagged.
    await chooseAssist(page, 'Chances');
    await expect.poll(() => shades(page)).toEqual(expectedShades);
    await expect(page.locator('.chance')).not.toHaveCount(0);
    await expect(residual(page)).toBeVisible();
    await expect.poll(() => flagged(page)).toEqual(solver.mines);

    await chooseAssist(page, 'Scores');
    await expect.poll(() => shades(page)).toEqual(expectedShades);
    await expect(page.locator('.chance')).not.toHaveCount(0);
    await expect(residual(page)).toBeVisible();
    expect(await flagged(page)).toEqual(solver.mines);

    // Back down: the figures go, and the flags that were placed stay.
    await chooseAssist(page, 'Hints only');
    await expect(page.locator('.chance')).toHaveCount(0);
    await expect(residual(page)).toHaveCount(0);
    expect(await flagged(page)).toEqual(solver.mines);

    await page.reload();
    await openPanel(page);
    await expect(
      settingsPanel(page).getByRole('button', { name: 'Hints only' }),
    ).toHaveAttribute('aria-pressed', 'true');
  });
});

test.describe('the chances of a mine on the tiles', () => {
  // A position in which the next move is a guess: where the risk would
  // differ from the chance of a mine.
  const guessGame = opened(GUESS_SEED);
  const guessView = toView(guessGame);
  const guessSolver = solve(guessView);
  const guessClosed = [...guessView.cells.keys()].filter(
    (i) => guessView.cells[i] === CLOSED && !guessSolver.mines.includes(i),
  );

  test('every closed tile shows its chance of a mine, whatever the weights', async ({
    page,
  }) => {
    // A weight remembered from the other level counts for nothing here.
    await start(page, { seed: GUESS_SEED, assist: 'chances', safety: 50 });
    await tile(page, FIRST).click();
    await expectBoard(page, autoFlagged(guessGame));

    await expect
      .poll(() => shades(page))
      .toEqual(
        Object.fromEntries(
          guessClosed.map((i) => [i, shadeOf(guessSolver.probabilities[i]!)]),
        ),
      );
    for (const i of guessClosed) {
      const percent = Math.round(guessSolver.probabilities[i]! * 100);
      await expect(tile(page, i)).toHaveAttribute(
        'aria-label',
        new RegExp(`, closed, ${percent}% mine$`),
      );
    }
    await expect(page.locator('[aria-label*="risk"]')).toHaveCount(0);
    // On every tile, away from the numbers too, where the tiles are all as
    // likely mines and so are drawn as one.
    await expectFigures(
      page,
      new Map(
        guessClosed.map((i) => [
          i,
          Math.round(guessSolver.probabilities[i]! * 100),
        ]),
      ),
    );
    expect(guessClosed.some((i) => guessSolver.frontier[i] !== 1)).toBe(true);
    await expect(residual(page)).toHaveText(
      `${(guessSolver.residual! * 100).toFixed(1)}%`,
    );
    expect(await flagged(page)).toEqual(guessSolver.mines);
  });

  test('a win is recorded under the level', async ({ page }) => {
    await start(page, { assist: 'chances' });
    await tile(page, FIRST).click();
    await win(page, game);
    const modal = resultModal(page);
    await expect(modal).toContainText('You won');
    await expect(modal.getByText('Chances', { exact: true })).toBeVisible();
    expect(Object.keys(await storedBestTimes(page))).toEqual([
      '9x9x10:chances',
    ]);
  });
});

test.describe('safety against progress', () => {
  // A position in which the next move is a guess.
  const guessGame = opened(GUESS_SEED);
  const guessView = toView(guessGame);
  const guessSolver = solve(guessView);
  const chances = progressChances(guessView, guessSolver)!;
  // The tiles that show a figure with full help: closed, and not flagged as
  // a proven mine.
  const guessClosed = [...guessView.cells.keys()].filter(
    (i) => guessView.cells[i] === CLOSED && !guessSolver.mines.includes(i),
  );
  const guessShown = autoFlagged(guessGame);
  const risk = (i: number, safety: number): number =>
    riskFigure(guessSolver.probabilities[i]!, chances[i]!, safety);
  const riskShades = (safety: number) =>
    Object.fromEntries(guessClosed.map((i) => [i, shadeOf(risk(i, safety))]));

  /**
   * Every closed tile stands for the weighed figure, on the frontier or not,
   * and shows it, or the slab it is part of does.
   */
  async function expectWeighed(page: Page, safety: number): Promise<void> {
    await expect.poll(() => shades(page)).toEqual(riskShades(safety));
    for (const i of guessClosed) {
      const percent = Math.round(risk(i, safety) * 100);
      await expect(tile(page, i)).toHaveAttribute(
        'aria-label',
        new RegExp(`, closed, risk ${percent}%$`),
      );
    }
    await expectFigures(
      page,
      new Map(guessClosed.map((i) => [i, Math.round(risk(i, safety) * 100)])),
    );
  }

  test('the tiles weigh the mine chance 90 to 10 against progress', async ({
    page,
  }) => {
    await start(page, { seed: GUESS_SEED });
    await tile(page, FIRST).click();
    await expectBoard(page, guessShown);

    await expectWeighed(page, 90);
    // Some figure differs from the plain chance, or there is nothing to see.
    expect(
      guessClosed.some(
        (i) =>
          Math.round(risk(i, 90) * 100) !==
          Math.round(guessSolver.probabilities[i]! * 100),
      ),
    ).toBe(true);
    // The top bar still has the plain chance of a mine.
    await expect(residual(page)).toHaveText(
      `${(guessSolver.residual! * 100).toFixed(1)}%`,
    );
  });

  test('when a tile is proven safe, the risk of every tile is its chance of a mine', async ({
    page,
  }) => {
    // Nothing is weighed then: the safe tile is the one to open, and every
    // other tile tells as much as it is safe.
    expect(solver.safe.length).toBeGreaterThan(0);
    await start(page);
    await tile(page, FIRST).click();
    await expectBoard(page, shown);
    await expect.poll(() => shades(page)).toEqual(expectedShades);
    await expect(page.locator('[aria-label*="risk"]')).toHaveCount(0);
    // Shown on every tile all the same, as the risk is.
    await expectFigures(
      page,
      new Map(
        rated.map((i) => [i, Math.round(solver.probabilities[i]! * 100)]),
      ),
    );
  });

  test('the slider sets the weights, and they are remembered', async ({
    page,
  }) => {
    await start(page, { seed: GUESS_SEED });
    await openPanel(page);
    await expect(safetySlider(page)).toHaveValue('10');
    await expect(settingsPanel(page).getByText('Safety 90%')).toBeVisible();
    await expect(settingsPanel(page).getByText('Progress 10%')).toBeVisible();
    await closePanel(page);
    await tile(page, FIRST).click();
    await expectWeighed(page, 90);

    // Safety alone: the chance of a mine, still on every tile.
    await setSafety(page, 100);
    for (const i of guessClosed) {
      const percent = Math.round(guessSolver.probabilities[i]! * 100);
      await expect(tile(page, i)).toHaveAttribute(
        'aria-label',
        new RegExp(`, closed, ${percent}% mine$`),
      );
    }
    await expectFigures(
      page,
      new Map(
        guessClosed.map((i) => [
          i,
          Math.round(guessSolver.probabilities[i]! * 100),
        ]),
      ),
    );

    // Progress alone, worked out for the position already on the board.
    await setSafety(page, 0);
    await expectWeighed(page, 0);
    await setSafety(page, 35);
    await expectWeighed(page, 35);

    await page.reload();
    await openPanel(page);
    await expect(safetySlider(page)).toHaveValue('65');
    await expect(settingsPanel(page).getByText('Safety 35%')).toBeVisible();
    await closePanel(page);
    await tile(page, FIRST).click();
    await expectWeighed(page, 35);
  });

  test('the slider is there only where the tiles show the risk', async ({
    page,
  }) => {
    await start(page, { assist: 'off' });
    await openPanel(page);
    const panel = settingsPanel(page);
    for (const level of ['Off', 'Hints only', 'Chances']) {
      await panel.getByRole('button', { name: level, exact: true }).click();
      await expect(safetySlider(page)).toHaveCount(0);
      await expect(panel.getByText(/Safety \d+%/)).toHaveCount(0);
    }
    await panel.getByRole('button', { name: 'Scores' }).click();
    await expect(safetySlider(page)).toBeVisible();
    await expect(safetySlider(page)).toBeEnabled();
  });
});

test.describe('a hint goes by the level of solver help', () => {
  // A position in which the best move known is no least likely mine, so that
  // the rules name other tiles. Looked for when a test first needs it, and
  // once: the search takes a moment, and not every worker runs these tests.
  let found: {
    seed: number;
    position: BoardView;
    solved: SolverResult;
  } | null = null;
  const guess = (): NonNullable<typeof found> => {
    if (found === null) {
      const seed = findSeed((state, solver) => {
        if (solver.status !== 'ok' || solver.safe.length > 0) return false;
        const seen = toView(state);
        // Most first clicks show one number and no more, and the rules
        // hardly ever part there: not worth the many solves it takes to see.
        if (seen.cells.filter((cell) => cell !== CLOSED).length < 2) {
          return false;
        }
        const best = hintTiles(seen, solver);
        return [
          hintTiles(seen, solver, 100),
          chanceHintTiles(seen, solver),
        ].every((others) => best.every((i) => !others.includes(i)));
      });
      const position = toView(opened(seed));
      found = { seed, position, solved: solve(position) };
    }
    return found;
  };
  const hinted = (page: Page): Locator => page.locator(HINTED);
  const hintedIndex = async (page: Page): Promise<number> =>
    Number(await hinted(page).getAttribute('data-index'));
  const askForHint = async (page: Page): Promise<void> => {
    await page.getByRole('button', { name: 'Hint', exact: true }).click();
    await expect(hinted(page)).toHaveCount(1);
  };

  test('where the tiles show the risk, by the weights of the slider', async ({
    page,
  }) => {
    const { seed, position, solved } = guess();
    await start(page, { seed, safety: 100 });
    await tile(page, FIRST).click();
    await askForHint(page);
    expect(hintTiles(position, solved, 100)).toContain(await hintedIndex(page));

    // The hint showing was chosen by the old weights.
    await setSafety(page, 90);
    await expect(hinted(page)).toHaveCount(0);
    await askForHint(page);
    expect(hintTiles(position, solved, 90)).toContain(await hintedIndex(page));
  });

  test('where they show the chance of a mine, by that chance alone', async ({
    page,
  }) => {
    // The weights, left where they start, would name another tile.
    const { seed, position, solved } = guess();
    await start(page, { seed, assist: 'chances' });
    await tile(page, FIRST).click();
    await askForHint(page);
    const at = await hintedIndex(page);
    expect(chanceHintTiles(position, solved)).toContain(at);
    expect(safestTiles(position, solved)).toContain(at);
    // The tile with the lowest figure on the board, then.
    const lowest = Math.min(
      ...[...position.cells.keys()]
        .filter((i) => position.cells[i] === CLOSED)
        .map((i) => solved.probabilities[i]!),
    );
    expect(solved.probabilities[at]).toBe(lowest);
  });

  test('where they show nothing, by the weights that win the most games', async ({
    page,
  }) => {
    // Whatever weight is remembered from the level that has the slider.
    const { seed, position, solved } = guess();
    await start(page, { seed, assist: 'hints', safety: 100 });
    await tile(page, FIRST).click();
    await askForHint(page);
    expect(hintTiles(position, solved)).toContain(await hintedIndex(page));
  });

  test('a hint that is showing goes when the level changes', async ({
    page,
  }) => {
    const { seed, position, solved } = guess();
    await start(page, { seed, assist: 'hints' });
    await tile(page, FIRST).click();
    await askForHint(page);
    await chooseAssist(page, 'Chances');
    await expect(hinted(page)).toHaveCount(0);
    await askForHint(page);
    expect(chanceHintTiles(position, solved)).toContain(
      await hintedIndex(page),
    );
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
    await expect(modal).toContainText('You won');
    await expect(modal).toContainText('New best time');
    await expect(modal.getByText('Off', { exact: true })).toBeVisible();
    expect(Object.keys(await storedBestTimes(page))).toEqual(['9x9x10:off']);

    // The same board with hints to be had has a best time of its own.
    await modal.getByRole('button', { name: 'Play again' }).click();
    await chooseAssist(page, 'Hints only');
    await tile(page, FIRST).click();
    await win(page, game);
    await expect(modal).toContainText('New best time');
    await expect(modal.getByText('Hints only', { exact: true })).toBeVisible();
    await expect(modal.getByText('Hints used').locator('+ dd')).toHaveText(
      'None',
    );
    expect(Object.keys(await storedBestTimes(page)).toSorted()).toEqual([
      '9x9x10:hints',
      '9x9x10:off',
    ]);

    // Reset forgets this level's time and leaves the other.
    const reset = modal.getByRole('button', { name: 'Reset best time' });
    await reset.click();
    await expect(reset).toBeDisabled();
    expect(Object.keys(await storedBestTimes(page))).toEqual(['9x9x10:off']);
  });

  test('help switched on for a moment still counts', async ({ page }) => {
    await start(page, { assist: 'off' });
    await tile(page, FIRST).click();
    await expectBoard(page, game);
    await chooseAssist(page, 'Hints only');
    await chooseAssist(page, 'Off');
    await win(page, game);

    const modal = resultModal(page);
    await expect(modal.getByText('Hints only', { exact: true })).toBeVisible();
    expect(Object.keys(await storedBestTimes(page))).toEqual(['9x9x10:hints']);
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
    await expect(modal.getByText('Scores', { exact: true })).toBeVisible();
    await expect(modal).not.toContainText('New best time');
    expect(await storedBestTimes(page)).toEqual({ '9x9x10': 1 });
  });
});

test.describe('the chance in the top bar', () => {
  test('is shaded as a tile with that chance of a mine is', async ({
    page,
  }) => {
    await start(page, { safety: 100 });
    const figure = residual(page);
    // Before the first move no tile is shaded, and neither is the figure.
    await expect(figure).not.toHaveClass(/shaded/);
    const plain = await colour(figure);

    await tile(page, FIRST).click();
    await expectBoard(page, shown);
    expect(solver.residual).not.toBeNull();
    await expect(figure).toHaveClass(/shaded/);
    expect(
      await figure.evaluate((element) =>
        (element as HTMLElement).style.getPropertyValue('--risk'),
      ),
    ).toBe(shadeOf(solver.residual!));
    // The very colour of a tile away from every number.
    const away = rated.find((i) => solver.frontier[i] !== 1)!;
    expect(await colour(figure)).toBe(await colour(tile(page, away)));
    expect(await colour(figure)).not.toBe(plain);

    // Once the game is over the tiles are not shaded, and neither is it. A
    // mine that is flagged would not open.
    const mine = minesOf(game).find((i) => !solver.mines.includes(i))!;
    await tile(page, mine).click({ force: true });
    await expect(resultModal(page)).toContainText('Game over');
    await expect(figure).not.toHaveClass(/shaded/);
    expect(await colour(figure)).toBe(plain);
  });
});

import type { Page } from '@playwright/test';
import { PRESETS } from '../src/core/boards';
import { neighbours } from '../src/core/board';
import {
  chord,
  createGame,
  reveal,
  toggleFlag,
  toView,
} from '../src/core/game';
import { hintTiles } from '../src/core/policy/hint';
import { needsGuess, solve } from '../src/core/solver';
import {
  chooseAssist,
  chordable,
  closedSafeTiles,
  closePanel,
  EASY,
  expect,
  expectBoard,
  FIRST,
  flagged,
  GUESS_SEED,
  HINTED,
  minesOf,
  opened,
  openPanel,
  resultModal,
  SAFE_SEED,
  SEED,
  settingsPanel,
  start,
  storedBestTimes,
  storedResults,
  test,
  tile,
  tiles,
  win,
} from './helpers';

const time = (page: Page) => page.getByTitle('Time', { exact: true });
const bombsLeft = (page: Page) => page.getByTitle('Mines left');
/** A chance as a tile prints it, in whole percent. */
const percent = (chance: number) => Math.round(chance * 100);
/** The lowest chance of a mine of any closed tile. */
const safestOf = (chances: Float64Array) =>
  Math.min(...[...chances].filter((chance) => !Number.isNaN(chance)));

test.describe('playing', () => {
  test('the first click opens what the engine says and starts the clock', async ({
    page,
  }) => {
    await start(page, { assist: 'off' });
    await expect(time(page)).toHaveText('00:00');
    await expect(bombsLeft(page)).toHaveText('10');

    await tile(page, FIRST).click();
    await expectBoard(page, opened(SEED));
    await expect(time(page)).toHaveText('00:01', { timeout: 3000 });
  });

  test('a right click flags and unflags, and a flagged tile does not open', async ({
    page,
  }) => {
    await start(page, { assist: 'off' });
    await tile(page, FIRST).click();
    let game = opened(SEED);
    const mine = minesOf(game)[0]!;

    await tile(page, mine).click({ button: 'right' });
    game = toggleFlag(game, mine);
    await expectBoard(page, game);
    await expect(bombsLeft(page)).toHaveText('9');

    // Opening a flagged mine would end the game; it must do nothing.
    await tile(page, mine).click();
    await expectBoard(page, game);
    await expect(resultModal(page)).toHaveCount(0);

    await tile(page, mine).click({ button: 'right' });
    await expectBoard(page, toggleFlag(game, mine));
    await expect(bombsLeft(page)).toHaveText('10');
  });

  test('a double click on a number opens its neighbours once its mines are flagged', async ({
    page,
  }) => {
    await start(page, { assist: 'off' });
    await tile(page, FIRST).click();
    let game = opened(SEED);
    const number = chordable(game);

    // Too few flags: nothing happens.
    await tile(page, number).dblclick();
    await expectBoard(page, game);

    for (const near of neighbours(EASY, number)) {
      if (game.mineMask[near] !== 1) continue;
      await tile(page, near).click({ button: 'right' });
      game = toggleFlag(game, near);
    }
    await tile(page, number).dblclick();
    const after = chord(game, number);
    expect(after).not.toBe(game);
    await expectBoard(page, after);
  });

  test('the keyboard opens with Space and flags with F', async ({ page }) => {
    await start(page, { assist: 'off' });
    await tile(page, FIRST).focus();
    await page.keyboard.press('Space');
    let game = opened(SEED);
    await expectBoard(page, game);

    const mine = minesOf(game)[0]!;
    await tile(page, mine).focus();
    await page.keyboard.press('f');
    game = toggleFlag(game, mine);
    await expectBoard(page, game);
    await page.keyboard.press('F');
    await expectBoard(page, toggleFlag(game, mine));
  });

  test('Enter points at a tile of the hint rule without opening the focused one', async ({
    page,
  }) => {
    // With hints only, the board is the engine's own: no flags placed.
    await start(page, { assist: 'hints' });
    await tile(page, FIRST).click();
    const game = opened(SEED);
    await expectBoard(page, game);

    const focused = minesOf(game)[0]!;
    await tile(page, focused).focus();
    await page.keyboard.press('Enter');

    const hinted = page.locator(HINTED);
    await expect(hinted).toHaveCount(1);
    const index = Number(await hinted.getAttribute('data-index'));
    expect(hintTiles(toView(game), solve(toView(game)))).toContain(index);
    // The focused tile is a mine: had Enter pressed it, the game would be over.
    await expectBoard(page, game);
  });
});

test.describe('the end of a game', () => {
  test('opening a mine loses, shows the mines, and Play again starts over', async ({
    page,
  }) => {
    await start(page, { assist: 'off' });
    await tile(page, FIRST).click();
    const game = opened(SEED);
    const mine = minesOf(game)[0]!;

    await tile(page, mine).click();
    await expectBoard(page, reveal(game, mine));
    await expect(page.locator('.tile.exploded')).toHaveAttribute(
      'data-index',
      String(mine),
    );
    const modal = resultModal(page);
    await expect(modal).toContainText('Game over');
    await expect(modal).toContainText('EASY');
    await expect(modal).toContainText('9 × 9');
    // After a loss the solver's figures are gone from the board.
    await expect(page.locator('.chance')).toHaveCount(0);

    const again = modal.getByRole('button', { name: 'Play again' });
    await expect(again).toBeFocused();
    await again.click();
    await expect(modal).toHaveCount(0);
    await expect(
      page.locator('[data-index][aria-label$=", closed"]'),
    ).toHaveCount(81);
    await expect(time(page)).toHaveText('00:00');
  });

  test('a lost game says whether a safer tile was there', async ({ page }) => {
    await start(page, { seed: GUESS_SEED, assist: 'chances' });
    const modal = resultModal(page);

    // The first click proves nothing, and here it leaves every tile as
    // likely a mine as every other: whichever goes off, no tile was safer.
    const game = opened(GUESS_SEED);
    const first = solve(toView(game)).probabilities;
    const any = minesOf(game)[0]!;
    expect(percent(first[any]!)).toBe(percent(safestOf(first)));
    await tile(page, FIRST).click();
    await tile(page, any).click();
    await expect(modal).toContainText('Game over');
    await expect(modal).toContainText('Bad luck');
    await expect(modal).toContainText(
      `No tile was less likely a mine than this one: ${percent(first[any]!)}%.`,
    );

    // One more tile opened, and a guess that a safer one was there for.
    const second = closedSafeTiles(game)
      .map((opening) => {
        const next = reveal(game, opening);
        const solver = solve(toView(next));
        const chances = solver.probabilities;
        const mine = minesOf(next).find(
          (at) =>
            chances[at]! < 1 &&
            percent(chances[at]!) > percent(safestOf(chances)),
        );
        return { opening, next, solver, chances, mine };
      })
      .find(
        ({ next, solver, mine }) =>
          next.status === 'playing' && needsGuess(solver) && mine !== undefined,
      );
    if (second === undefined) throw new Error('no second move leaves a choice');
    await modal.getByRole('button', { name: 'Play again' }).click();
    await tile(page, FIRST).click();
    await tile(page, second.opening).click();
    await tile(page, second.mine!).click();
    await expect(modal).toContainText('A safer tile was there');
    await expect(modal).toContainText(
      `This one was ${percent(second.chances[second.mine!]!)}% likely a mine, ` +
        `the safest ${percent(safestOf(second.chances))}%.`,
    );

    // Put aside, the result keeps to its one line.
    await modal.getByRole('button', { name: 'View board' }).click();
    await expect(modal).not.toContainText('A safer tile');
  });

  test('a lost game says when a tile was proven safe, with solver help off too', async ({
    page,
  }) => {
    await start(page, { seed: SAFE_SEED, assist: 'off' });
    await tile(page, FIRST).click();
    const game = opened(SAFE_SEED);
    const solver = solve(toView(game));
    const mine = minesOf(game).find((at) => solver.probabilities[at]! < 1);
    if (mine === undefined) throw new Error('every mine is proven');

    await tile(page, mine).click();
    const modal = resultModal(page);
    await expect(modal).toContainText('Avoidable');
    await expect(modal).toContainText(
      `${solver.safe.length} tiles were proven safe.`,
    );

    // A game won has no such line.
    await modal.getByRole('button', { name: 'Play again' }).click();
    await tile(page, FIRST).click();
    await win(page, game);
    await expect(modal).toContainText('You won');
    await expect(modal.locator('.verdict')).toHaveCount(0);
  });

  test('the result counts the games won and lost, also between visits', async ({
    page,
  }) => {
    await start(page, { assist: 'off' });
    const game = opened(SEED);
    const modal = resultModal(page);
    const again = modal.getByRole('button', { name: 'Play again' });
    const lose = async () => {
      await tile(page, FIRST).click();
      await tile(page, minesOf(game)[0]!).click();
      await expect(modal).toContainText('Game over');
    };

    await lose();
    await expect(modal).toContainText('0 of 1 · 0%');
    await again.click();
    await tile(page, FIRST).click();
    await win(page, game);
    await expect(modal).toContainText('You won');
    await expect(modal).toContainText('1 of 2 · 50%');
    expect(await storedResults(page)).toEqual({
      '9x9x10:off': { won: 1, lost: 1 },
    });

    // A game left unfinished is not counted, and the count is there on the
    // next visit.
    await again.click();
    await tile(page, FIRST).click();
    await page.reload();
    await lose();
    await expect(modal).toContainText('1 of 3 · 33%');

    // Another level of solver help is counted apart.
    await again.click();
    await chooseAssist(page, 'Hints only');
    await lose();
    await expect(modal).toContainText('0 of 1 · 0%');

    // Reset forgets this level's games and leaves the other's.
    const reset = modal.getByRole('button', { name: 'Reset games won' });
    await reset.click();
    await expect(reset).toBeDisabled();
    await expect(modal).not.toContainText('0 of 1');
    expect(await storedResults(page)).toEqual({
      '9x9x10:off': { won: 1, lost: 2 },
    });
  });

  test('a game with a hint is counted apart from a game without', async ({
    page,
  }) => {
    await start(page);
    const game = opened(SEED);
    const modal = resultModal(page);

    await tile(page, FIRST).click();
    await page.keyboard.press('Enter');
    await expect(page.locator(HINTED)).toHaveCount(1);
    await win(page, game);
    await expect(modal).toContainText('You won');
    await expect(modal.getByText('Hints used').locator('+ dd')).toHaveText('1');
    await expect(modal).toContainText('1 of 1 · 100%');
    await expect(modal).toContainText('New best time');

    // The same board without a hint: its first game and its first time.
    await modal.getByRole('button', { name: 'Play again' }).click();
    await tile(page, FIRST).click();
    await win(page, game);
    await expect(modal).toContainText('You won');
    await expect(modal.getByText('Hints used').locator('+ dd')).toHaveText(
      'None',
    );
    await expect(modal).toContainText('1 of 1 · 100%');
    await expect(modal).toContainText('New best time');
    expect(await storedResults(page)).toEqual({
      '9x9x10': { won: 1, lost: 0 },
      '9x9x10+hint': { won: 1, lost: 0 },
    });
    expect(await storedBestTimes(page)).toEqual({
      '9x9x10': expect.any(Number),
      '9x9x10+hint': expect.any(Number),
    });

    // Reset forgets the games without a hint only.
    await modal.getByRole('button', { name: 'Reset games won' }).click();
    expect(await storedResults(page)).toEqual({
      '9x9x10+hint': { won: 1, lost: 0 },
    });
  });

  test('the result can be put aside to look at the board, and brought back', async ({
    page,
  }) => {
    await start(page, { assist: 'off' });
    await tile(page, FIRST).click();
    const mine = minesOf(opened(SEED))[0]!;
    await tile(page, mine).click();
    const modal = resultModal(page);
    await expect(modal).toContainText('Solver help');

    await modal.getByRole('button', { name: 'View board' }).click();
    // What is left names the result and still starts the next game.
    await expect(modal).toContainText('Game over');
    await expect(modal).not.toContainText('Solver help');
    const again = modal.getByRole('button', { name: 'Play again' });
    await expect(again).toBeFocused();
    // It lies along the bottom edge, clear of the tile that exploded.
    const strip = (await modal.boundingBox())!;
    const viewport = page.viewportSize()!;
    expect(strip.y + strip.height).toBeLessThanOrEqual(viewport.height);
    expect(strip.y).toBeGreaterThan(viewport.height * 0.75);

    await modal.getByRole('button', { name: 'Result' }).click();
    await expect(modal).toContainText('Solver help');
    await modal.getByRole('button', { name: 'View board' }).click();
    await again.click();
    await expect(modal).toHaveCount(0);
    await expectBoard(page, createGame(EASY, SEED));

    // The next result is shown in full again.
    await tile(page, FIRST).click();
    await tile(page, mine).click();
    await expect(modal).toContainText('Solver help');
  });

  test('the top bar still works behind the result', async ({ page }) => {
    await start(page, { assist: 'off' });
    await tile(page, FIRST).click();
    await tile(page, minesOf(opened(SEED))[0]!).click();
    await expect(resultModal(page)).toBeVisible();

    await openPanel(page);
    await settingsPanel(page).getByRole('button', { name: 'Normal' }).click();
    await expect(resultModal(page)).toHaveCount(0);
    await expect(tiles(page)).toHaveCount(256);
  });
});

test.describe('modes and sizing', () => {
  test('the presets and the custom sliders change the board', async ({
    page,
  }) => {
    await start(page);
    await openPanel(page);
    const panel = settingsPanel(page);

    await panel.getByRole('button', { name: 'Normal' }).click();
    await expect(tiles(page)).toHaveCount(16 * 16);
    await expect(bombsLeft(page)).toHaveText('40');

    await panel.getByRole('button', { name: 'Difficult' }).click();
    await expect(tiles(page)).toHaveCount(16 * 30);
    await expect(bombsLeft(page)).toHaveText('99');

    // Custom starts from the board in play and does not restart it.
    await panel.getByRole('button', { name: 'Custom' }).click();
    await expect(tiles(page)).toHaveCount(16 * 30);
    await page.locator('#rowRange').fill('5');
    await expect(tiles(page)).toHaveCount(5 * 30);
    await expect(bombsLeft(page)).toHaveText('30');
    await page.locator('#mineRange').fill('7');
    await expect(bombsLeft(page)).toHaveText('7');

    await panel.getByRole('button', { name: 'Easy' }).click();
    await expect(tiles(page)).toHaveCount(81);
  });

  test('a reload keeps the chosen board and starts a new game on it', async ({
    page,
  }) => {
    const normal = PRESETS.normal;
    await start(page, { assist: 'off' });
    await openPanel(page);
    await settingsPanel(page).getByRole('button', { name: 'Normal' }).click();
    await closePanel(page);
    await expect(tiles(page)).toHaveCount(256);

    // A game under way: a tile opened, a flag placed, the clock running.
    await tile(page, 0).click();
    await tile(page, 255).click({ button: 'right' });
    await expectBoard(page, toggleFlag(opened(SEED, normal, 0), 255));
    await expect(time(page)).toHaveText('00:01', { timeout: 3000 });

    await page.reload();
    await expectBoard(page, createGame(normal, SEED));
    await expect(time(page)).toHaveText('00:00');
    await expect(bombsLeft(page)).toHaveText('40');
    await openPanel(page);
    await expect(
      settingsPanel(page).getByRole('button', { name: 'Normal' }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  test('a reload keeps a custom board and its sliders', async ({ page }) => {
    await start(page);
    await openPanel(page);
    const panel = settingsPanel(page);
    const custom = panel.getByRole('button', { name: 'Custom' });

    // Custom is kept even while its size is still that of the easy board.
    await custom.click();
    await page.reload();
    await expect(tiles(page)).toHaveCount(81);
    await openPanel(page);
    await expect(custom).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#rowRange')).toHaveValue('9');

    await page.locator('#rowRange').fill('5');
    await page.locator('#columnRange').fill('12');
    await page.locator('#mineRange').fill('7');
    await expect(tiles(page)).toHaveCount(5 * 12);

    await page.reload();
    await expect(tiles(page)).toHaveCount(5 * 12);
    await expect(bombsLeft(page)).toHaveText('7');
    await openPanel(page);
    await expect(custom).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#rowRange')).toHaveValue('5');
    await expect(page.locator('#columnRange')).toHaveValue('12');
    await expect(page.locator('#mineRange')).toHaveValue('7');
  });

  test('the board fits under the top bar with square tiles, also after a resize', async ({
    page,
  }) => {
    await start(page);
    await openPanel(page);
    await settingsPanel(page)
      .getByRole('button', { name: 'Difficult' })
      .click();
    await closePanel(page);
    await expect(tiles(page)).toHaveCount(480);

    const fits = async () => {
      const viewport = page.viewportSize()!;
      const nav = (await page.getByRole('banner').boundingBox())!;
      const first = (await tile(page, 0).boundingBox())!;
      const last = (await tile(page, 479).boundingBox())!;
      expect(Math.abs(first.width - first.height)).toBeLessThan(0.5);
      expect(first.width).toBeGreaterThan(8);
      expect(first.y).toBeGreaterThanOrEqual(nav.y + nav.height);
      expect(first.x).toBeGreaterThanOrEqual(0);
      expect(last.x + last.width).toBeLessThanOrEqual(viewport.width);
      expect(last.y + last.height).toBeLessThanOrEqual(viewport.height);
      // 30 columns: the board keeps its shape, only the tiles change size.
      expect(last.x - first.x).toBeCloseTo(29 * first.width, 0);
    };
    await fits();
    await page.setViewportSize({ width: 520, height: 900 });
    await fits();
    await page.setViewportSize({ width: 1600, height: 500 });
    await fits();
  });
});

/** A button of the rule of the first click, in the settings panel. */
const firstClick = (page: Page, name: string) =>
  settingsPanel(page).getByRole('button', { name, exact: true });

test.describe('the first click', () => {
  test('keeps the tiles around it clear once that is chosen, which is remembered', async ({
    page,
  }) => {
    await start(page, { assist: 'off' });
    await tile(page, FIRST).click();
    // As the game starts out, only the tile itself is safe: here, a number.
    await expectBoard(page, opened(SEED));

    await openPanel(page);
    await expect(firstClick(page, 'Safe tile')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await firstClick(page, 'Safe area').click();
    await expect(firstClick(page, 'Safe area')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(settingsPanel(page)).toContainText('always opens an area');
    // Another rule is another board: the game starts over.
    await expectBoard(page, createGame(EASY, SEED));
    await expect(time(page)).toHaveText('00:00');
    await closePanel(page);

    const game = opened(SEED, EASY, FIRST, 'area');
    expect(toView(game).cells[FIRST]).toBe(0);
    await tile(page, FIRST).click();
    await expectBoard(page, game);

    await page.reload();
    await tile(page, FIRST).click();
    await expectBoard(page, game);
    await openPanel(page);
    await expect(firstClick(page, 'Safe area')).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    // And back: the same seed deals the board it dealt at first.
    await firstClick(page, 'Safe tile').click();
    await closePanel(page);
    await tile(page, FIRST).click();
    await expectBoard(page, opened(SEED));
  });

  test('leaves room for nine mines fewer on a custom board when it keeps an area clear', async ({
    page,
  }) => {
    await start(page, { assist: 'off' });
    await openPanel(page);
    const panel = settingsPanel(page);
    await panel.getByRole('button', { name: 'Custom' }).click();
    await page.locator('#rowRange').fill('5');
    await page.locator('#columnRange').fill('6');
    const mines = page.locator('#mineRange');
    await expect(mines).toHaveAttribute('max', '29');
    await mines.fill('29');
    await expect(bombsLeft(page)).toHaveText('29');

    // The board keeps its size and gives up the mines that no longer fit.
    await firstClick(page, 'Safe area').click();
    await expect(tiles(page)).toHaveCount(30);
    await expect(mines).toHaveAttribute('max', '21');
    await expect(mines).toHaveValue('21');
    await expect(bombsLeft(page)).toHaveText('21');
    // A smaller board would have no room for a mine beside the area.
    await expect(page.locator('#rowRange')).toHaveAttribute('min', '4');
    await expect(page.locator('#columnRange')).toHaveAttribute('min', '4');

    // Every tile outside the area is a mine now, so the first click wins.
    await closePanel(page);
    await tile(page, 7).click();
    await expect(resultModal(page)).toContainText('You won');
    await expectBoard(
      page,
      opened(SEED, { rows: 5, cols: 6, mines: 21 }, 7, 'area'),
    );

    await openPanel(page);
    await firstClick(page, 'Safe tile').click();
    await expect(mines).toHaveAttribute('max', '29');
    await expect(mines).toHaveValue('21');
    await expect(page.locator('#rowRange')).toHaveAttribute('min', '2');
  });

  test('has best times and games won of its own under each rule', async ({
    page,
  }) => {
    await start(page);
    const modal = resultModal(page);
    await tile(page, FIRST).click();
    await win(page, opened(SEED));
    await expect(modal).toContainText('You won');
    await expect(modal.getByText('First click').locator('+ dd')).toHaveText(
      'Safe tile',
    );
    await expect(modal).toContainText('1 of 1 · 100%');

    await openPanel(page);
    await firstClick(page, 'Safe area').click();
    await expect(modal).toHaveCount(0);
    await closePanel(page);
    const game = opened(SEED, EASY, FIRST, 'area');
    expect(game.status).toBe('playing');
    await tile(page, FIRST).click();
    await win(page, game);
    await expect(modal).toContainText('You won');
    await expect(modal.getByText('First click').locator('+ dd')).toHaveText(
      'Safe area',
    );
    // Its first game and its first time, whatever the other rule has seen.
    await expect(modal).toContainText('1 of 1 · 100%');
    await expect(modal).toContainText('New best time');
    expect(await storedResults(page)).toEqual({
      '9x9x10': { won: 1, lost: 0 },
      '9x9x10+area': { won: 1, lost: 0 },
    });
    expect(await storedBestTimes(page)).toEqual({
      '9x9x10': expect.any(Number),
      '9x9x10+area': expect.any(Number),
    });

    // Reset forgets the games of the rule in force only.
    await modal.getByRole('button', { name: 'Reset games won' }).click();
    expect(await storedResults(page)).toEqual({
      '9x9x10': { won: 1, lost: 0 },
    });
  });
});

test.describe('full solver help, the default', () => {
  test('flags exactly the tiles the solver proves to be mines', async ({
    page,
  }) => {
    await start(page);
    await tile(page, FIRST).click();
    const game = opened(SEED);
    const { mines } = solve(toView(game));
    expect(mines.length).toBeGreaterThan(0);

    await expect.poll(() => flagged(page)).toEqual(mines);
    await expect(bombsLeft(page)).toHaveText(String(10 - mines.length));
  });
});

test.describe('the link to the project', () => {
  test('is in the top bar where there is room, and opens GitHub in a tab of its own', async ({
    page,
  }) => {
    await start(page);
    const link = page
      .getByRole('banner')
      .getByRole('link', { name: 'Source code on GitHub' });
    await expect(link).toHaveAttribute(
      'href',
      'https://github.com/mrybok/SlopSweeper',
    );
    // In this tab it would end the game in progress.
    await expect(link).toHaveAttribute('target', '_blank');

    // The narrowest bar that has it: still one line, nothing off the page.
    await page.setViewportSize({ width: 561, height: 800 });
    const box = (await link.boundingBox())!;
    const settings = (await page
      .getByRole('button', { name: 'Settings' })
      .boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(561);
    expect(Math.abs(box.y - settings.y)).toBeLessThan(2);

    // A phone's bar has no room for it.
    await page.setViewportSize({ width: 412, height: 839 });
    await expect(link).toBeHidden();
  });
});

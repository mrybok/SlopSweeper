import { describe, expect, it } from 'vitest';
import { createGame, reveal, toView } from '../../core/game';
import { ENDGAME_MAX_LAYOUTS, endgameChoice } from '../../core/policy/endgame';
import { hintTiles } from '../../core/policy/hint';
import { withOpened } from '../../core/policy/lookahead';
import { tradeTiles } from '../../core/policy/trade';
import { solveCounted } from '../../core/solver';
import { CLOSED, MINE } from '../../core/types';
import {
  chancesOf,
  ENDGAME,
  HINT_STEPS,
  hintExamples,
  hintStep,
  leastLikely,
  letterOf,
  LOOKAHEAD,
  openingOf,
  patchNeighbours,
  percent,
  scoreOf,
  scoresOf,
  shownIn,
  TRADE,
  viewOf,
  whereIs,
  zeroChance,
} from './positions';

// The figures of the text on the solver print what `positions.ts` counts,
// and the text beside them states some of the same numbers in words. These
// tests hold the two together: when one fails, a rule or a weight has
// changed, and `docs/heuristics.md` has to be read again against the figure.

describe('viewOf', () => {
  it('reads a drawing: closed tiles, empty ones and numbers', () => {
    const view = viewOf(['#.1', '82#'], 3);
    expect(view.rows).toBe(2);
    expect(view.cols).toBe(3);
    expect(view.mines).toBe(3);
    expect([...view.cells]).toEqual([CLOSED, 0, 1, 8, 2, CLOSED]);
  });

  it('draws the positions as their games reach them', () => {
    // The 4×4 game of the endgame, from its seed.
    let game = createGame({ rows: 4, cols: 4, mines: 4 }, 30);
    for (const tile of [0, 10, 3, 7, 11]) game = reveal(game, tile);
    expect([...ENDGAME.view.cells]).toEqual([...toView(game).cells]);
    // The two easy games, as the hint plays them.
    game = createGame({ rows: 9, cols: 9, mines: 10 }, 163);
    for (const tile of [0, 19, 20, 21]) game = reveal(game, tile);
    expect([...LOOKAHEAD.view.cells]).toEqual([...toView(game).cells]);
    game = createGame({ rows: 9, cols: 9, mines: 10 }, 24);
    for (const tile of [0, 8, 24]) game = reveal(game, tile);
    expect([...TRADE.view.cells]).toEqual([...toView(game).cells]);
  });
});

describe('the words for a tile', () => {
  it('says where a tile is, counted from one', () => {
    expect(whereIs(LOOKAHEAD.view, 0)).toBe('row 1, column 1');
    expect(whereIs(LOOKAHEAD.view, 28)).toBe('row 4, column 2');
    expect(whereIs(ENDGAME.view, 13)).toBe('row 4, column 2');
  });

  it('knows the letters the text gives', () => {
    expect(letterOf(LOOKAHEAD, 28)).toBe('A');
    expect(letterOf(LOOKAHEAD, 30)).toBe('B');
    expect(letterOf(LOOKAHEAD, 29)).toBeNull();
    expect(letterOf(ENDGAME, 13)).toBe('C');
  });

  it('writes a share with one decimal', () => {
    expect(percent(0.7)).toBe('70.0');
    expect(percent(0.04761)).toBe('4.8');
    expect(percent(1)).toBe('100.0');
  });
});

describe('one move ahead', () => {
  const { A, B } = LOOKAHEAD.named as { A: number; B: number };
  const a = openingOf(LOOKAHEAD, A);
  const b = openingOf(LOOKAHEAD, B);

  it('has two least likely mines, and a hint that takes A', () => {
    expect(LOOKAHEAD.layouts).toBe(407673126n);
    expect(leastLikely(LOOKAHEAD)).toEqual([A, B]);
    expect(chancesOf(LOOKAHEAD).hints).toEqual([A]);
    expect(hintTiles(LOOKAHEAD.view, LOOKAHEAD.solver, 100)).toEqual([A]);
  });

  it('counts what the text says of A and B', () => {
    expect(percent(1 - a.safe)).toBe('4.8');
    expect(percent(1 - b.safe)).toBe('4.8');
    expect(percent(a.progress)).toBe('70.0');
    expect(percent(b.progress)).toBe('11.1');
  });

  it('proves the three tiles below A safe once A shows a 2', () => {
    const two = a.outcomes.find((outcome) => outcome.shown === 2)!;
    expect(two.kind).toBe('progress');
    expect(percent(two.share)).toBe('70.0');
    expect(two.solver!.safe).toEqual([36, 37, 38]);
    expect(two.view.cells[A]).toBe(2);
    // The view the figure opens from is left as it was.
    expect(LOOKAHEAD.view.cells[A]).toBe(CLOSED);
  });

  it('gives the outcomes in order, the mine last, and all of the layouts', () => {
    for (const opening of [a, b]) {
      const shown = opening.outcomes.map((outcome) => outcome.shown);
      expect(shown.at(-1)).toBeNull();
      const numbers = shown.slice(0, -1) as number[];
      const ordered = [...numbers];
      ordered.sort((x, y) => x - y);
      expect(numbers).toEqual(ordered);
      const whole = opening.outcomes.reduce((sum, o) => sum + o.share, 0);
      expect(whole).toBeCloseTo(1, 12);
      const mine = opening.outcomes.at(-1)!;
      expect(mine.kind).toBe('mine');
      expect(mine.solver).toBeNull();
      expect(mine.view.cells[opening.tile]).toBe(MINE);
      expect(mine.share).toBeCloseTo(1 - opening.safe, 12);
      const progress = opening.outcomes
        .filter((outcome) => outcome.kind === 'progress')
        .reduce((sum, outcome) => sum + outcome.share, 0);
      expect(progress).toBeCloseTo(opening.progress, 12);
    }
    // B makes progress with a 0 and next to never otherwise.
    expect(b.outcomes[0]!.shown).toBe(0);
    expect(b.outcomes[0]!.kind).toBe('progress');
  });

  it('calls a safe tile that proves no other safe nothing', () => {
    for (const opening of [a, b]) {
      for (const outcome of opening.outcomes) {
        if (outcome.solver === null) continue;
        expect(outcome.kind, `shows ${outcome.shown}`).toBe(
          outcome.solver.safe.length > 0 ? 'progress' : 'nothing',
        );
      }
    }
    // A proves a tile safe with its 2 alone: a 3, a 4 or a 5 leave a guess.
    expect(a.outcomes.map((outcome) => outcome.kind)).toEqual([
      'progress',
      'nothing',
      'nothing',
      'nothing',
      'mine',
    ]);
  });

  it('counts a tile that shows an 8', () => {
    // Eight mines on nine tiles: the middle is safe in one layout of nine.
    const view = viewOf(['###', '###', '###'], 8);
    const { result, layouts } = solveCounted(view);
    const middle = openingOf(
      { view, solver: result, layouts: layouts!, named: {} },
      4,
    );
    expect(middle.safe).toBeCloseTo(1 / 9, 12);
    expect(middle.outcomes.map((outcome) => outcome.shown)).toEqual([8, null]);
  });

  it('leaves out the mine for a tile that cannot be one', () => {
    // After A shows its 2 the tile below it is proven safe.
    const two = a.outcomes.find((outcome) => outcome.shown === 2)!;
    const after = solveCounted(two.view);
    const below = openingOf(
      {
        view: two.view,
        solver: after.result,
        layouts: after.layouts!,
        named: {},
      },
      37,
    );
    expect(below.safe).toBe(1);
    expect(below.outcomes.every((outcome) => outcome.kind !== 'mine')).toBe(
      true,
    );
  });
});

describe('the trade', () => {
  const { A, B } = TRADE.named as { A: number; B: number };
  const a = openingOf(TRADE, A);
  const b = openingOf(TRADE, B);

  it('has A among the least likely mines and B among the best scores', () => {
    expect(TRADE.layouts).toBe(267096186n);
    // Three tiles in a row are equally unlikely mines; of them the hint
    // that goes by the chance takes A, which tells the most.
    expect(leastLikely(TRADE)).toEqual([32, A, 34]);
    expect(chancesOf(TRADE).hints).toEqual([A]);
    expect(tradeTiles(TRADE.view, TRADE.solver)).toEqual([B, 26]);
    expect(scoresOf(TRADE).hints).toEqual([B, 26]);
  });

  it('counts what the text says of A and B', () => {
    expect(percent(a.safe)).toBe('92.1');
    expect(percent(a.progress)).toBe('56.2');
    expect(percent(b.safe)).toBe('90.9');
    expect(percent(b.progress)).toBe('90.9');
    expect(percent(scoreOf(a))).toBe('87.6');
    expect(percent(scoreOf(b))).toBe('90.9');
    // At other weights: safety alone, and even weights.
    expect(scoreOf(a, 100)).toBeCloseTo(a.safe, 12);
    expect(scoreOf(a, 50)).toBeCloseTo((a.safe + a.progress) / 2, 12);
  });

  it('has B and the tile marked 91 share one mine', () => {
    const mine = TRADE.solver.probabilities;
    expect(mine[B]! + mine[25]!).toBeCloseTo(1, 12);
    expect(Math.round(mine[25]! * 100)).toBe(91);
    for (const outcome of b.outcomes) {
      if (outcome.solver === null) continue;
      expect(outcome.solver.safe).toContain(26);
      expect(outcome.solver.mines).toContain(25);
    }
  });

  it('shows the figures of the two levels of solver help', () => {
    const chances = chancesOf(TRADE);
    const scores = scoresOf(TRADE);
    // With Chances A shows 8; with Scores A shows 12 and B shows 9.
    expect(Math.round(chances.risks[A]! * 100)).toBe(8);
    expect(Math.round(scores.risks[A]! * 100)).toBe(12);
    expect(Math.round(scores.risks[B]! * 100)).toBe(9);
    // The risk is the score turned upside down.
    expect(scores.risks[A]!).toBeCloseTo(1 - scoreOf(a), 12);
    expect(scores.risks[B]!).toBeCloseTo(1 - scoreOf(b), 12);
    // What the eighth of the weight is on: a mine, or nothing proven.
    expect(scores.nothing[A]!).toBeCloseTo(1 - a.progress, 12);
    expect(scores.risks[A]!).toBeCloseTo(
      0.875 * chances.risks[A]! + 0.125 * scores.nothing[A]!,
      12,
    );
    // An open tile has no figure.
    expect(chances.risks[8]).toBeNaN();
    expect(scores.risks[8]).toBeNaN();
    // With all the weight on safety the figures are the chances.
    const safe = scoresOf(TRADE, 100);
    expect(safe.risks[A]).toBe(chances.risks[A]);
    expect(safe.hints).toEqual([A]);
  });
});

/** What a tile of the endgame shows in each of its layouts, in their order. */
const shownInEach = (tile: number): (number | null)[] =>
  ENDGAME.fits.map((layout) => shownIn(ENDGAME, layout, tile));

describe('near the end', () => {
  const { A, B, C } = ENDGAME.named as { A: number; B: number; C: number };

  it('has five layouts, with A the least likely mine', () => {
    expect(ENDGAME.layouts).toBe(5n);
    expect(ENDGAME.fits).toHaveLength(5);
    expect(leastLikely(ENDGAME)).toEqual([A]);
    expect(ENDGAME.solver.probabilities[A]).toBeCloseTo(0.2, 12);
    expect(ENDGAME.solver.probabilities[B]).toBeCloseTo(0.4, 12);
    for (const layout of ENDGAME.fits) {
      expect(layout.reduce((sum, mine) => sum + mine, 0)).toBe(4);
    }
  });

  it('wins two layouts by A and three by B', () => {
    expect(ENDGAME.wins).toEqual({ A: 2, B: 3 });
    expect(endgameChoice(ENDGAME.view, { prefer: [A] })).toEqual({
      tiles: [B],
      wins: 3,
      layouts: 5,
    });
  });

  it('lists the layouts in the order the figure explains them in', () => {
    expect(shownInEach(A)).toEqual([null, 1, 1, 1, 1]);
    expect(shownInEach(B)).toEqual([1, 2, 2, null, null]);
    // After B shows a 2, C is safe and tells the two layouts apart.
    const [, third, fourth] = shownInEach(C);
    expect(third).not.toBeNull();
    expect(fourth).not.toBeNull();
    expect(third).not.toBe(fourth);
    // After A shows its 1, B and C are each a mine in two of the four.
    const left = ENDGAME.fits.slice(1);
    expect(left.filter((layout) => layout[B] === 1)).toHaveLength(2);
    expect(left.filter((layout) => layout[C] === 1)).toHaveLength(2);
    expect(endgameChoice(withOpened(ENDGAME.view, A, 1))!.wins).toBe(2);
  });

  it('counts the mines around a tile in a layout', () => {
    const layout = Uint8Array.from([
      1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1,
    ]);
    const of = { view: viewOf(['####', '####', '####', '####'], 3) };
    expect(shownIn(of, layout, 0)).toBeNull();
    expect(shownIn(of, layout, 1)).toBe(1);
    expect(shownIn(of, layout, 2)).toBe(1);
    // At the left wall: the tile at the end of the row above is no neighbour.
    expect(shownIn(of, layout, 4)).toBe(1);
    expect(shownIn(of, layout, 8)).toBe(0);
    expect(shownIn(of, layout, 5)).toBe(1);
    expect(shownIn(of, layout, 6)).toBe(1);
    expect(shownIn(of, layout, 9)).toBe(0);
    expect(shownIn(of, layout, 10)).toBe(1);
    expect(shownIn(of, layout, 11)).toBe(1);
    expect(shownIn(of, layout, 12)).toBe(0);
    expect(shownIn(of, layout, 15)).toBeNull();
  });
});

describe('the first click', () => {
  const size = { rows: 5, cols: 5 };
  const none = { top: false, right: false, bottom: false, left: false };

  it('gives the chances the text states for 3, 5 and 8 neighbours', () => {
    expect(zeroChance(0)).toBe(1);
    expect(percent(zeroChance(3))).toBe('49.8');
    expect(percent(zeroChance(5))).toBe('31.3');
    expect(percent(zeroChance(8))).toBe('15.4');
  });

  it('counts a corner, a side and the middle of the board', () => {
    const corner = { ...none, top: true, left: true };
    expect(patchNeighbours(size, corner, 0)).toEqual({
      seen: [1, 5, 6],
      count: 3,
    });
    expect(patchNeighbours(size, { ...none, top: true }, 2)).toEqual({
      seen: [1, 3, 6, 7, 8],
      count: 5,
    });
    expect(patchNeighbours(size, none, 12)).toEqual({
      seen: [6, 7, 8, 11, 13, 16, 17, 18],
      count: 8,
    });
  });

  it('counts the neighbours the patch does not show', () => {
    // The board goes on to the right and below: all eight are there.
    expect(patchNeighbours(size, none, 24)).toEqual({
      seen: [18, 19, 23],
      count: 8,
    });
    expect(patchNeighbours(size, none, 0)).toEqual({
      seen: [1, 5, 6],
      count: 8,
    });
    // A wall to the right and one below make it a corner.
    const corner = { ...none, right: true, bottom: true };
    expect(patchNeighbours(size, corner, 24).count).toBe(3);
    expect(patchNeighbours(size, { ...none, bottom: true }, 22).count).toBe(5);
    expect(patchNeighbours(size, { ...none, right: true }, 14).count).toBe(5);
    expect(patchNeighbours(size, { ...none, left: true }, 10).count).toBe(5);
    expect(patchNeighbours(size, { ...none, top: true }, 4).count).toBe(5);
  });
});

describe('how a hint is chosen', () => {
  const examples = hintExamples();

  it('has a position for each step, decided by that step', () => {
    expect(HINT_STEPS).toEqual(['untouched', 'proven', 'few', 'many']);
    for (const step of HINT_STEPS) {
      expect(hintStep(examples[step]), step).toBe(step);
    }
  });

  it('searches up to the number of layouts the endgame does', () => {
    const most = BigInt(ENDGAME_MAX_LAYOUTS);
    expect(hintStep({ ...TRADE, layouts: most })).toBe('few');
    expect(hintStep({ ...TRADE, layouts: most + 1n })).toBe('many');
  });

  it('says where the figures are weighed against progress', () => {
    // With a tile proven safe the board shows the chance of a mine.
    expect(examples.untouched.weighed).toBe(true);
    expect(examples.proven.weighed).toBe(false);
    expect(examples.few.weighed).toBe(true);
    expect(examples.many.weighed).toBe(true);
  });

  it('lights a corner of an untouched board', () => {
    const { view, hints, solver } = examples.untouched;
    expect([...view.cells].every((cell) => cell === CLOSED)).toBe(true);
    expect(hints).toEqual([0, 8, 72, 80]);
    // Nothing tells the tiles apart: 10 mines on 81 tiles.
    expect(percent(solver.probabilities[0]!)).toBe('12.3');
  });

  it('lights a tile proven safe where there is one', () => {
    const { hints, solver, risks } = examples.proven;
    expect(solver.safe).toEqual([36, 37, 38]);
    // Of several, the one whose number is most likely to prove more.
    expect(hints).toEqual([36]);
    expect(risks[36]).toBe(0);
  });

  it('lights the tile the search finds with few layouts left', () => {
    const { hints, layouts, named } = examples.few;
    expect(layouts).toBe(5n);
    expect(hints).toEqual([named.B]);
  });

  it('lights the tile with the best score otherwise', () => {
    const { hints, layouts, named, view, solver } = examples.many;
    expect(layouts).toBeGreaterThan(1000n);
    expect(hints).toContain(named.B);
    expect(hints).toEqual(hintTiles(view, solver));
  });
});

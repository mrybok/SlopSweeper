import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { HINT_SAFETY, SAFETY_WEIGHT } from '../../core/policy/risk';
import {
  HIGHEST,
  LOWEST,
  numberOf,
  PATCH_GAMES,
  PATCH_SIDE,
  PATCHES,
  RUNGS,
  SERIES,
  WEIGHT_BOARDS,
  WEIGHT_RUNS,
} from './measured';

// The charts of the text on the solver draw what `measured.ts` holds, and
// the text has the same figures in its tables. These tests hold the two
// together: a figure changed in one place and not the other fails here.

const text = readFileSync('docs/heuristics.md', 'utf8');

/** The rows of the table whose first heading is `heading`, cell by cell. */
function table(heading: string): string[][] {
  const lines = text.split('\n');
  const head = lines.findIndex((line) => line.startsWith(`| ${heading}`));
  expect(head, heading).toBeGreaterThanOrEqual(0);
  const rows: string[][] = [];
  // After the heading comes the line of dashes, and then the rows.
  for (let at = head + 2; lines[at]?.startsWith('|'); at++) {
    rows.push(
      lines[at]!.split('|')
        .slice(1, -1)
        .map((cell) => cell.trim()),
    );
  }
  return rows;
}

describe('numberOf', () => {
  it('reads a figure as the text writes it', () => {
    expect(numberOf('+0.41')).toBe(0.41);
    expect(numberOf('−1.30')).toBe(-1.3);
    expect(numberOf('−0.0')).toBe(-0);
    expect(numberOf('52.8')).toBe(52.8);
  });
});

describe('what a chart calls its parts', () => {
  it('names the two rules of the first click apart', () => {
    expect(SERIES.tile).toMatch(/^Safe tile, /);
    expect(SERIES.area).toMatch(/^Safe area, /);
  });

  it('names every rule, each by a name of its own', () => {
    const names = RUNGS.map((rung) => rung.name);
    for (const name of names) expect(name).toMatch(/^[A-Z]\w* /);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe('the rules, each added to the ones above it', () => {
  const rows = table('Rule ');

  it('are the rows of the first table of the text', () => {
    expect(rows).toHaveLength(RUNGS.length);
    RUNGS.forEach((rung, at) => {
      const [, tile, tileGain, area, areaGain] = rows[at]!;
      expect(tile, rung.name).toBe(`${rung.won.tile}%`);
      expect(area, rung.name).toBe(`${rung.won.area}%`);
      // The first gain of a column is written with its unit.
      expect(tileGain!.replace(' points', ''), rung.name).toBe(
        rung.gain?.tile.gain ?? '',
      );
      expect(areaGain!.replace(' points', ''), rung.name).toBe(
        rung.gain?.area.gain ?? '',
      );
    });
  });

  it('have the intervals the text gives their gains', () => {
    // The text writes a sign where it reads better, so both are compared
    // without the plus.
    const plain = text.replaceAll('+', '');
    for (const rung of RUNGS) {
      for (const { gain, low, high } of Object.values(rung.gain ?? {})) {
        const stated = `${gain} points (${low} to ${high})`.replaceAll('+', '');
        expect(plain, `${rung.name}: ${stated}`).toContain(stated);
      }
    }
  });

  it('gain what the bars are apart, as far as a figure is rounded', () => {
    // A gain is measured game by game, and the trade on other boards than
    // the rule above it, so it need not be the difference to the decimal.
    RUNGS.forEach((rung, at) => {
      if (rung.gain === null) return;
      for (const rule of ['tile', 'area'] as const) {
        const apart =
          numberOf(rung.won[rule]) - numberOf(RUNGS[at - 1]!.won[rule]);
        expect(
          Math.abs(apart - numberOf(rung.gain[rule].gain)),
          `${rung.name}, ${rule}`,
        ).toBeLessThan(0.15);
      }
    });
  });
});

describe('the weight of safety in the trade', () => {
  const rows = table('Weight of safety');

  it('are the rows of the table of weights', () => {
    expect(rows).toHaveLength(WEIGHT_RUNS.length);
    WEIGHT_RUNS.forEach((run, at) => {
      const [safety, parts, tile, tileGuesses, area, areaGuesses] = rows[at]!;
      const name = `${run.safety}%`;
      expect(safety, name).toBe(`${run.safety}%`);
      expect(parts, name).toBe(run.parts);
      const stated = (rule: 'tile' | 'area'): string => {
        const { gain, low, high } = run.gain[rule];
        return `${gain} (${low} to ${high})`;
      };
      expect(tile, name).toBe(stated('tile'));
      expect(area, name).toBe(stated('area'));
      expect(tileGuesses, name).toBe(run.gain.tile.guesses);
      expect(areaGuesses, name).toBe(run.gain.area.guesses);
    });
    expect(WEIGHT_BOARDS).toMatch(/^\d{1,3}(,\d{3})+$/);
    expect(text).toContain(`${WEIGHT_BOARDS} expert boards`);
  });

  it('are the shares their parts make, each played once', () => {
    let before = 0;
    for (const run of WEIGHT_RUNS) {
      const [safe, progress] = run.parts.split(' to ').map(Number);
      const share = (100 * safe!) / (safe! + progress!);
      expect(run.safety, run.parts).toBe(Math.round(share * 10) / 10);
      // From the least on safety to the most, as the chart lays them out.
      expect(run.safety).toBeGreaterThan(before);
      before = run.safety;
    }
  });

  it('have the weight the hint plays at among them', () => {
    // The chart says the figures of that weight while none is pointed at.
    const played = WEIGHT_RUNS.filter((run) => run.safety === HINT_SAFETY);
    expect(played).toHaveLength(1);
    expect(played[0]!.parts).toBe(`${SAFETY_WEIGHT} to 1`);
  });

  it('lie within their intervals, and within the chart', () => {
    for (const run of WEIGHT_RUNS) {
      for (const { gain, low, high } of Object.values(run.gain)) {
        expect(numberOf(low)).toBeLessThanOrEqual(numberOf(gain));
        expect(numberOf(gain)).toBeLessThanOrEqual(numberOf(high));
        expect(numberOf(low)).toBeGreaterThanOrEqual(LOWEST);
        expect(numberOf(high)).toBeLessThanOrEqual(HIGHEST);
      }
    }
  });

  it('gain at the weight of the hint what the trade is said to gain', () => {
    const played = WEIGHT_RUNS.find((run) => run.safety === HINT_SAFETY)!;
    const trade = RUNGS.at(-1)!.gain!;
    for (const rule of ['tile', 'area'] as const) {
      const { gain, low, high } = played.gain[rule];
      expect(gain).toBe(trade[rule].gain);
      expect(low.replace('+', '')).toBe(trade[rule].low);
      expect(high.replace('+', '')).toBe(trade[rule].high);
    }
  });
});

describe('the first click, tile by tile', () => {
  // The tile each patch is named for, and what the text states for it from
  // 100,000 games: games won under each rule, and the tiles opened.
  const named = [
    { patch: PATCHES.corner, tile: 0, won: [35.7, 43.8], opened: [15.8, 15.8] },
    { patch: PATCHES.side, tile: 2, won: [34.4, 47.8], opened: [25, 26] },
    {
      patch: PATCHES.middle,
      tile: 12,
      won: [32.6, 49.3],
      opened: [40.5, 40.5],
    },
  ] as const;

  it('has a figure for every tile of a patch', () => {
    for (const patch of Object.values(PATCHES)) {
      for (const figures of [patch.won.tile, patch.won.area, patch.opened]) {
        expect(figures).toHaveLength(PATCH_SIDE * PATCH_SIDE);
      }
      for (const wins of [...patch.won.tile, ...patch.won.area]) {
        expect(Number.isInteger(wins)).toBe(true);
        expect(wins).toBeGreaterThan(0);
        expect(wins).toBeLessThan(PATCH_GAMES);
      }
    }
  });

  it('agrees with the text where the text has a figure', () => {
    for (const { patch, tile, won, opened } of named) {
      // A rougher run of the same play: within the two intervals.
      const rates = [patch.won.tile[tile]!, patch.won.area[tile]!].map(
        (wins) => (wins / PATCH_GAMES) * 100,
      );
      rates.forEach((rate, at) => {
        expect(Math.abs(rate - won[at]!)).toBeLessThan(1.3);
      });
      expect(patch.opened[tile]).toBeGreaterThanOrEqual(opened[0]);
      expect(patch.opened[tile]).toBeLessThanOrEqual(opened[1]);
    }
    for (const stated of ['opens 15.8 tiles', '25 to 26', '40.5']) {
      expect(text).toContain(stated);
    }
  });

  it('opens more the further a tile is from the walls', () => {
    // A first click with a safe area: a corner's area is cut off by two
    // walls, a side's by one.
    const { opened } = PATCHES.corner;
    for (let step = 1; step < PATCH_SIDE; step++) {
      const diagonal = (at: number): number => opened[at * (PATCH_SIDE + 1)]!;
      expect(diagonal(step)).toBeGreaterThan(diagonal(step - 1));
    }
    expect(Math.max(...PATCHES.side.opened)).toBeLessThan(
      Math.min(...PATCHES.middle.opened),
    );
  });
});

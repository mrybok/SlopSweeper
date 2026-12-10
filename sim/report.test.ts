import { describe, expect, it } from 'vitest';
import type { SimOptions } from './options';
import { emptyRecords } from './play';
import type { RangeRecords } from './play';
import { formatText, summarise } from './report';

function options(policies: string[], games: number): SimOptions {
  return {
    config: { rows: 9, cols: 9, mines: 10 },
    start: 'tile',
    games,
    firstSeed: 1,
    policies,
    threads: 2,
    nodeBudget: undefined,
    json: false,
  };
}

function records(
  won: number[],
  guesses: number[] = [],
  tied: number[] = [],
  equals: number[] = [],
): RangeRecords {
  const result = emptyRecords(won.length);
  result.won.set(won);
  result.guesses.set(guesses);
  result.tied.set(tied);
  result.equals.set(equals);
  return result;
}

/** Four games of two policies; only the first has guesses left to chance. */
const played = [
  records([1, 1, 0, 0], [1, 2, 3, 4], [0, 1, 1, 2], [0, 3, 2, 7]),
  records([1, 0, 1, 1]),
];

describe('summarise', () => {
  const summary = summarise(options(['first', 'random'], 4), played, 2);

  it('gives each policy its wins, rate and interval', () => {
    expect(summary.policies.map((policy) => policy.name)).toEqual([
      'first',
      'random',
    ]);
    const [first, random] = summary.policies;
    expect(first).toMatchObject({ wins: 2, winRate: 0.5, guessesPerGame: 2.5 });
    expect(random).toMatchObject({ wins: 3, winRate: 0.75 });
    expect(first!.interval.low).toBeLessThan(0.5);
    expect(first!.interval.high).toBeGreaterThan(0.5);
  });

  it('gives the guesses left to chance per game, and the tiles per such guess', () => {
    const [first, random] = summary.policies;
    // 4 such guesses in 4 games, picked among 12 tiles in all.
    expect(first).toMatchObject({ tiedPerGame: 1, tilesPerTie: 3 });
    expect(random).toMatchObject({ tiedPerGame: 0, tilesPerTie: 0 });
  });

  it('gives the solves per game', () => {
    const solved = records([1, 0, 1, 1]);
    solved.solves.set([3, 5, 4, 8]);
    const [only] = summarise(options(['first'], 4), [solved], 1).policies;
    expect(only!.solvesPerGame).toBe(5);
  });

  it('compares the later policies with the first, game by game', () => {
    expect(summary.comparisons).toHaveLength(1);
    expect(summary.comparisons[0]).toMatchObject({
      policy: 'random',
      baseline: 'first',
      difference: 0.25,
      onlyPolicyWon: 2,
      onlyBaselineWon: 1,
      bothWon: 1,
      neitherWon: 0,
      disagreement: 0.75,
      pValue: 1,
    });
    const { interval } = summary.comparisons[0]!;
    expect(interval.low).toBeLessThan(0.25);
    expect(interval.high).toBeGreaterThan(0.25);
  });

  it('survives JSON', () => {
    expect(JSON.parse(JSON.stringify(summary))).toEqual(summary);
  });
});

describe('formatText', () => {
  it('says what the first click was protected from', () => {
    const summary = summarise(
      { ...options(['first'], 4), start: 'area' },
      [played[0]!],
      2,
    );
    expect(summary.start).toBe('area');
    expect(formatText(summary).split('\n')[1]).toBe(
      'First click: neither the first tile opened nor a tile next to it is a mine (area)',
    );
  });

  it('lays the results out as two tables', () => {
    const text = formatText(
      summarise(options(['first', 'random'], 4), played, 2),
    );
    const lines = text.split('\n');
    expect(lines[0]).toBe(
      'Board 9x9 with 10 mines, 4 games per policy (seeds 1 to 4)',
    );
    expect(lines[1]).toBe(
      'First click: the first tile opened is never a mine (tile)',
    );
    expect(lines[2]).toBe('2 threads, 2.0 s, 4 games/s');
    expect(text).toMatch(/Guesses\/game {2}Tied\/game {2}Tiles\/tie$/m);
    expect(text).toMatch(
      /^first {3}2 {4}50\.0% .* to .*% {2}2\.50 {10}1\.00 {7}3\.0$/m,
    );
    // No guess left to chance: no number of tiles to give.
    expect(text).toMatch(/^random {2}3 {4}75\.0% .* {2}0\.00 {7}-$/m);
    expect(text).toContain(
      'Tied: guesses picked at random among tiles the policy held equal.',
    );
    expect(text).toContain('Against first on the same games');
    expect(text).toMatch(
      /^random {2}\+25\.0 +[+-]\d+\.\d to \+\d+\.\d +2 +1 +75\.0% +1\.000$/m,
    );
    expect(lines.at(-1)).toBe('p is from the exact McNemar test.');
    expect(lines.every((line) => line === line.trimEnd())).toBe(true);
  });

  it('reads like this, to the letter', () => {
    const text = formatText(
      summarise(options(['first', 'random'], 4), played, 2),
    );
    expect(text.split('\n')).toEqual([
      'Board 9x9 with 10 mines, 4 games per policy (seeds 1 to 4)',
      'First click: the first tile opened is never a mine (tile)',
      '2 threads, 2.0 s, 4 games/s',
      '',
      'Policy  Won  Win rate  95% interval    Guesses/game  Tied/game  Tiles/tie',
      'first   2    50.0%     15.0% to 85.0%  2.50          1.00       3.0',
      'random  3    75.0%     30.1% to 95.4%  0.00          0.00       -',
      '',
      'Tied: guesses picked at random among tiles the policy held equal. Tiles/tie: how many, on average.',
      '',
      'Against first on the same games (difference in percentage points):',
      'Policy  Difference  95% interval    Only it won  Only first won  Disagree  p',
      'random  +25.0       -47.3 to +80.6  2            1               75.0%     1.000',
      '',
      'p is from the exact McNemar test.',
    ]);
  });

  it('shows a loss as a negative difference and a small p as a bound', () => {
    const baseline = records(Array.from({ length: 40 }, () => 1));
    const worse = records(
      Array.from({ length: 40 }, (_, i) => (i < 20 ? 1 : 0)),
    );
    const text = formatText(
      summarise(
        options(['first', 'random', 'centre'], 40),
        [baseline, worse, baseline],
        1,
      ),
    );
    expect(text).toMatch(
      /^random +-50\.0 +-\d+\.\d to -\d+\.\d +0 +20 +50\.0% +<0\.001$/m,
    );
    expect(text).toMatch(
      /^centre +\+0\.0 +-\d+\.\d to \+\d+\.\d +0 +0 +0\.0% +1\.000$/m,
    );
    expect(text).toContain('not corrected for making 2 comparisons.');
  });

  it('has no comparison for a single policy, and reports partial solves', () => {
    const alone = records([1, 0]);
    expect(
      formatText(summarise(options(['first'], 2), [alone], 1)),
    ).not.toMatch(/Against|partial/);
    alone.partial.set([3, 1]);
    expect(formatText(summarise(options(['first'], 2), [alone], 1))).toContain(
      '4 solves ran out of budget and were only partial.',
    );
  });
});

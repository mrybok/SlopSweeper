import type { BoardConfig, StartRule } from '../src/core/types';
import type { SimOptions } from './options';
import type { RangeRecords } from './play';
import { mcnemarExact, pairCounts, pairedDifference, wilson } from './stats';
import type { Interval } from './stats';

export interface PolicySummary {
  name: string;
  wins: number;
  winRate: number;
  /** 95% Wilson interval for the win rate. */
  interval: Interval;
  guessesPerGame: number;
  /**
   * Guesses per game that were left to chance: the policy held several
   * tiles equal and the tile opened was picked among them at random.
   */
  tiedPerGame: number;
  /** How many tiles such a pick was made among, on average. 0 without any. */
  tilesPerTie: number;
  solvesPerGame: number;
  /** Solves that ran out of budget, over all games. */
  partialSolves: number;
}

/** A policy against the baseline, on the same games. */
export interface Comparison {
  policy: string;
  baseline: string;
  /** Win rate of the policy minus that of the baseline. */
  difference: number;
  /** 95% interval for the difference. */
  interval: Interval;
  onlyPolicyWon: number;
  onlyBaselineWon: number;
  bothWon: number;
  neitherWon: number;
  /** Share of games that only one of the two won. */
  disagreement: number;
  /** Exact McNemar test, two-sided. */
  pValue: number;
}

export interface Summary {
  board: BoardConfig;
  /** What the first click of every game was protected from. */
  start: StartRule;
  games: number;
  firstSeed: number;
  threads: number;
  seconds: number;
  policies: PolicySummary[];
  comparisons: Comparison[];
}

function sum(values: Uint16Array | Uint32Array): number {
  let total = 0;
  for (const value of values) total += value;
  return total;
}

/** `records[p]` holds the games of `options.policies[p]`, in seed order. */
export function summarise(
  options: SimOptions,
  records: readonly RangeRecords[],
  seconds: number,
): Summary {
  const { games } = options;
  const policies = options.policies.map((name, p): PolicySummary => {
    const played = records[p]!;
    let wins = 0;
    for (const won of played.won) wins += won;
    const tied = sum(played.tied);
    return {
      name,
      wins,
      winRate: wins / games,
      interval: wilson(wins, games),
      guessesPerGame: sum(played.guesses) / games,
      tiedPerGame: tied / games,
      tilesPerTie: tied === 0 ? 0 : sum(played.equals) / tied,
      solvesPerGame: sum(played.solves) / games,
      partialSolves: sum(played.partial),
    };
  });

  const baseline = options.policies[0]!;
  const comparisons = options.policies.slice(1).map((policy, p): Comparison => {
    const counts = pairCounts(records[p + 1]!.won, records[0]!.won);
    return {
      policy,
      baseline,
      ...pairedDifference(counts),
      onlyPolicyWon: counts.onlyA,
      onlyBaselineWon: counts.onlyB,
      bothWon: counts.both,
      neitherWon: counts.neither,
      disagreement: (counts.onlyA + counts.onlyB) / games,
      pValue: mcnemarExact(counts.onlyA, counts.onlyB),
    };
  });

  return {
    board: options.config,
    start: options.start,
    games,
    firstSeed: options.firstSeed,
    threads: options.threads,
    seconds,
    policies,
    comparisons,
  };
}

function percent(fraction: number): string {
  return `${(fraction * 100).toFixed(1)}%`;
}

/** A difference of two rates, in percentage points, always signed. */
function points(fraction: number): string {
  const text = (fraction * 100).toFixed(1);
  return fraction >= 0 ? `+${text}` : text;
}

function pValue(p: number): string {
  return p < 0.001 ? '<0.001' : p.toFixed(3);
}

/** What a game's first click was protected from, in words. */
const START_TEXT: Readonly<Record<StartRule, string>> = {
  tile: 'the first tile opened is never a mine (tile)',
  area: 'neither the first tile opened nor a tile next to it is a mine (area)',
};

/** Rows as left-aligned columns, two spaces apart. */
function table(rows: readonly (readonly string[])[]): string[] {
  const widths: number[] = [];
  for (const row of rows) {
    row.forEach((cell, column) => {
      widths[column] = Math.max(widths[column] ?? 0, cell.length);
    });
  }
  return rows.map((row) =>
    row
      .map((cell, column) => cell.padEnd(widths[column]!))
      .join('  ')
      .trimEnd(),
  );
}

export function formatText(summary: Summary): string {
  const { board, games, firstSeed, policies, comparisons } = summary;
  const played = games * policies.length;
  const lines = [
    `Board ${board.rows}x${board.cols} with ${board.mines} mines, ` +
      `${games} games per policy (seeds ${firstSeed} to ${firstSeed + games - 1})`,
    `First click: ${START_TEXT[summary.start]}`,
    `${summary.threads} threads, ${summary.seconds.toFixed(1)} s, ` +
      `${Math.round(played / summary.seconds)} games/s`,
    '',
    ...table([
      [
        'Policy',
        'Won',
        'Win rate',
        '95% interval',
        'Guesses/game',
        'Tied/game',
        'Tiles/tie',
      ],
      ...policies.map((policy) => [
        policy.name,
        String(policy.wins),
        percent(policy.winRate),
        `${percent(policy.interval.low)} to ${percent(policy.interval.high)}`,
        policy.guessesPerGame.toFixed(2),
        policy.tiedPerGame.toFixed(2),
        policy.tiedPerGame === 0 ? '-' : policy.tilesPerTie.toFixed(1),
      ]),
    ]),
    '',
    'Tied: guesses picked at random among tiles the policy held equal. ' +
      'Tiles/tie: how many, on average.',
  ];

  if (comparisons.length > 0) {
    const baseline = comparisons[0]!.baseline;
    lines.push(
      '',
      `Against ${baseline} on the same games (difference in percentage points):`,
      ...table([
        [
          'Policy',
          'Difference',
          '95% interval',
          'Only it won',
          `Only ${baseline} won`,
          'Disagree',
          'p',
        ],
        ...comparisons.map((comparison) => [
          comparison.policy,
          points(comparison.difference),
          `${points(comparison.interval.low)} to ${points(comparison.interval.high)}`,
          String(comparison.onlyPolicyWon),
          String(comparison.onlyBaselineWon),
          percent(comparison.disagreement),
          pValue(comparison.pValue),
        ]),
      ]),
      '',
      'p is from the exact McNemar test' +
        (comparisons.length > 1
          ? `, not corrected for making ${comparisons.length} comparisons.`
          : '.'),
    );
  }

  const partial = policies.reduce((n, policy) => n + policy.partialSolves, 0);
  if (partial > 0) {
    lines.push(`${partial} solves ran out of budget and were only partial.`);
  }
  return lines.join('\n');
}

// What the simulator measured and the figures draw. Nothing here is counted
// by the app: a win rate takes tens of thousands of games. Every figure is
// written as `docs/heuristics.md` has it in its tables, sign and decimals
// included, and `measured.test.ts` holds one against the other.

import type { StartRule } from '../../core/types';

/** A figure as the text writes it (`+0.41`, `−1.30`), as a number. */
export function numberOf(text: string): number {
  return Number(text.replace('−', '-'));
}

/** What each rule of the first click is called in a chart. */
export const SERIES: Readonly<Record<StartRule, string>> = {
  tile: 'Safe tile, first click a corner',
  area: 'Safe area, first click the middle of the board',
};

// --- the rules, each added to the ones above it -----------------------------

/** What a rule gained over the one above it, in points, with its interval. */
export interface Gain {
  readonly gain: string;
  readonly low: string;
  readonly high: string;
}

export interface Rung {
  /** The rule, as the chart names it. */
  readonly name: string;
  /** Expert games won, in percent, by the rule of the first click. */
  readonly won: Readonly<Record<StartRule, string>>;
  /** `null` for the first: there is no rule above it. */
  readonly gain: Readonly<Record<StartRule, Gain>> | null;
}

const gain = (points: string, low: string, high: string): Gain => ({
  gain: points,
  low,
  high,
});

export const RUNGS: readonly Rung[] = [
  {
    name: 'A random tile that is not a proven mine',
    won: { tile: '22.9', area: '36.9' },
    gain: null,
  },
  {
    name: 'The least likely mine, a random one among equals',
    won: { tile: '35.7', area: '49.3' },
    gain: {
      tile: gain('+12.8', '12.5', '13.1'),
      area: gain('+12.4', '12.1', '12.7'),
    },
  },
  {
    name: 'Among equals, one with the fewest neighbours',
    won: { tile: '37.9', area: '49.2' },
    gain: {
      tile: gain('+2.3', '1.9', '2.6'),
      area: gain('−0.1', '−0.4', '+0.1'),
    },
  },
  {
    name: 'Among equals, the one most likely to prove another tile safe',
    won: { tile: '39.6', area: '51.2' },
    gain: {
      tile: gain('+1.7', '1.4', '2.0'),
      area: gain('+2.1', '1.8', '2.4'),
    },
  },
  {
    name: 'With at most 1,000 layouts left, every line of play tried',
    won: { tile: '40.3', area: '52.5' },
    gain: {
      tile: gain('+0.8', '0.7', '0.9'),
      area: gain('+1.3', '1.2', '1.4'),
    },
  },
  {
    name: 'Before that, a little safety traded for progress (the hint)',
    won: { tile: '40.6', area: '52.7' },
    gain: {
      tile: gain('+0.39', '0.34', '0.44'),
      area: gain('+0.24', '0.19', '0.29'),
    },
  },
];

// --- the weight of safety in the trade --------------------------------------

/** What a weight gained over the player that keeps to the least likely mine. */
export interface WeightGain extends Gain {
  /** Guesses a game. */
  readonly guesses: string;
}

export interface WeightRun {
  /**
   * How much being safe counts, in percent, to the decimal the text gives
   * it: two parts to one are `66.7`.
   */
  readonly safety: number;
  /** The same as parts of safety to parts of progress. */
  readonly parts: string;
  readonly gain: Readonly<Record<StartRule, WeightGain>>;
}

const weighed = (
  points: string,
  low: string,
  high: string,
  guesses: string,
): WeightGain => ({ gain: points, low, high, guesses });

/**
 * What the chart of the weights runs between, in points: every figure and
 * every interval has to lie within.
 */
export const LOWEST = -1.25;
export const HIGHEST = 0.5;

/** The expert boards every weight was played on, under each rule. */
export const WEIGHT_BOARDS = '1,000,000';

/** The weights that were played, from the least on safety to the most. */
export const WEIGHT_RUNS: readonly WeightRun[] = [
  {
    safety: 50,
    parts: '1 to 1',
    gain: {
      tile: weighed('−1.11', '−1.18', '−1.04', '3.77'),
      area: weighed('−0.91', '−0.98', '−0.84', '3.03'),
    },
  },
  {
    safety: 66.7,
    parts: '2 to 1',
    gain: {
      tile: weighed('−0.28', '−0.35', '−0.22', '3.91'),
      area: weighed('−0.40', '−0.46', '−0.33', '3.11'),
    },
  },
  {
    safety: 75,
    parts: '3 to 1',
    gain: {
      tile: weighed('+0.03', '−0.03', '+0.09', '3.98'),
      area: weighed('−0.14', '−0.20', '−0.08', '3.17'),
    },
  },
  {
    safety: 80,
    parts: '4 to 1',
    gain: {
      tile: weighed('+0.22', '+0.16', '+0.28', '4.04'),
      area: weighed('+0.06', '+0.00', '+0.12', '3.23'),
    },
  },
  {
    safety: 83.3,
    parts: '5 to 1',
    gain: {
      tile: weighed('+0.31', '+0.26', '+0.37', '4.08'),
      area: weighed('+0.19', '+0.13', '+0.24', '3.27'),
    },
  },
  {
    safety: 85.7,
    parts: '6 to 1',
    gain: {
      tile: weighed('+0.37', '+0.32', '+0.43', '4.11'),
      area: weighed('+0.22', '+0.17', '+0.28', '3.30'),
    },
  },
  {
    safety: 87.5,
    parts: '7 to 1',
    gain: {
      tile: weighed('+0.39', '+0.34', '+0.44', '4.15'),
      area: weighed('+0.24', '+0.19', '+0.29', '3.33'),
    },
  },
  {
    safety: 88.9,
    parts: '8 to 1',
    gain: {
      tile: weighed('+0.37', '+0.32', '+0.42', '4.17'),
      area: weighed('+0.26', '+0.21', '+0.31', '3.35'),
    },
  },
  {
    safety: 90,
    parts: '9 to 1',
    gain: {
      tile: weighed('+0.31', '+0.27', '+0.36', '4.19'),
      area: weighed('+0.27', '+0.22', '+0.32', '3.37'),
    },
  },
  {
    safety: 95,
    parts: '19 to 1',
    gain: {
      tile: weighed('+0.23', '+0.19', '+0.26', '4.27'),
      area: weighed('+0.17', '+0.14', '+0.21', '3.45'),
    },
  },
];

// --- the first click, tile by tile ------------------------------------------

/** The side of a patch of the first-click figure, in tiles. */
export const PATCH_SIDE = 5;

/** The expert games each tile of a patch was opened first in, a rule. */
export const PATCH_GAMES = 10_000;

/**
 * A patch of the expert board, and what a first click on each of its tiles
 * led to, row by row. These are rougher runs than the tables of the text
 * rest on, and are in the figure alone:
 *
 * - `won`: the games won of `PATCH_GAMES` (seeds 10,001 to 20,000), with
 *   the least likely mine, a random one among equals, played after it: the
 *   players `random-at-R-C` of the simulator, under each rule of the first
 *   click. A tile of the right or the lower half of the board was played as
 *   its mirror image, which plays the same;
 * - `opened`: the tiles a first click opens on average with a safe area,
 *   counted with the game itself over the boards of seeds 1 to 100,000.
 */
export interface Patch {
  /** The row and the column of its first tile, counted from 0. */
  readonly top: number;
  readonly left: number;
  readonly won: Readonly<Record<StartRule, readonly number[]>>;
  readonly opened: readonly number[];
}

export const PATCHES: Readonly<Record<'corner' | 'side' | 'middle', Patch>> = {
  corner: {
    top: 0,
    left: 0,
    won: {
      // prettier-ignore
      tile: [
      3568, 3539, 3456, 3408, 3415,
      3504, 3378, 3312, 3335, 3281,
      3432, 3342, 3253, 3222, 3173,
      3408, 3298, 3265, 3217, 3252,
      3448, 3299, 3272, 3202, 3170,
      ],
      // prettier-ignore
      area: [
      4430, 4570, 4839, 4707, 4692,
      4646, 4803, 4943, 4986, 4888,
      4793, 4835, 4986, 4967, 4907,
      4813, 5016, 4996, 5076, 4938,
      4721, 4864, 4925, 4932, 4991,
      ],
    },
    // prettier-ignore
    opened: [
      15.8, 19.1, 21.3, 22.8, 23.9,
      19.1, 23.4, 26.0, 27.8, 29.2,
      21.3, 26.1, 29.0, 31.0, 32.4,
      22.8, 27.8, 31.0, 33.0, 34.5,
      23.8, 29.2, 32.4, 34.4, 36.0,
    ],
  },
  side: {
    top: 0,
    left: 13,
    won: {
      // prettier-ignore
      tile: [
      3450, 3462, 3462, 3450, 3512,
      3353, 3327, 3327, 3353, 3347,
      3294, 3293, 3293, 3294, 3320,
      3212, 3177, 3177, 3212, 3206,
      3236, 3207, 3207, 3236, 3224,
      ],
      // prettier-ignore
      area: [
      4811, 4812, 4812, 4811, 4774,
      4826, 4994, 4994, 4826, 4878,
      4917, 4908, 4908, 4917, 4905,
      5037, 4976, 4976, 5037, 4989,
      4803, 4915, 4915, 4803, 4817,
      ],
    },
    // prettier-ignore
    opened: [
      26.0, 25.9, 26.0, 26.0, 26.0,
      31.5, 31.5, 31.5, 31.6, 31.6,
      34.8, 34.9, 35.0, 34.9, 34.9,
      37.0, 37.1, 37.0, 37.0, 37.0,
      38.7, 38.6, 38.6, 38.7, 38.6,
    ],
  },
  middle: {
    top: 6,
    left: 13,
    won: {
      // prettier-ignore
      tile: [
      3224, 3279, 3279, 3224, 3251,
      3268, 3217, 3217, 3268, 3206,
      3268, 3217, 3217, 3268, 3206,
      3224, 3279, 3279, 3224, 3251,
      3115, 3203, 3203, 3115, 3259,
      ],
      // prettier-ignore
      area: [
      4873, 5005, 5005, 4873, 4872,
      4928, 4920, 4920, 4928, 4895,
      4928, 4920, 4920, 4928, 4895,
      4873, 5005, 5005, 4873, 4872,
      4983, 4885, 4885, 4983, 5037,
      ],
    },
    // prettier-ignore
    opened: [
      40.0, 40.1, 40.2, 40.2, 40.2,
      40.4, 40.5, 40.5, 40.5, 40.5,
      40.4, 40.5, 40.5, 40.5, 40.4,
      40.2, 40.3, 40.2, 40.2, 40.1,
      39.7, 39.7, 39.6, 39.6, 39.6,
    ],
  },
};

import { parseArgs } from 'node:util';
import { createGame } from '../src/core/game';
import { openingOf, POLICIES, policyNamed } from '../src/core/policy';
import { START_RULES } from '../src/core/types';
import type { BoardConfig, StartRule } from '../src/core/types';

/** The game's own boards, under the names its settings use. */
const BOARDS = new Map<string, BoardConfig>([
  ['easy', { rows: 9, cols: 9, mines: 10 }],
  ['normal', { rows: 16, cols: 16, mines: 40 }],
  ['difficult', { rows: 16, cols: 30, mines: 99 }],
]);

/** Seeds are unsigned 32-bit integers. */
const MAX_SEED = 0xffff_ffff;

export interface SimOptions {
  config: BoardConfig;
  /** What the first click of every game is protected from. */
  start: StartRule;
  /** Games per policy. Game `i` has seed `firstSeed + i` for every policy. */
  games: number;
  firstSeed: number;
  /** Names from `POLICIES`; the first is the one the others are compared to. */
  policies: string[];
  threads: number;
  /** `nodeBudget` for the solver; `undefined` for its default. */
  nodeBudget: number | undefined;
  json: boolean;
}

export type Command =
  { kind: 'run'; options: SimOptions } | { kind: 'help' } | { kind: 'list' };

/** A mistake in the arguments, to be shown without a stack trace. */
export class UsageError extends Error {}

export const USAGE = `Usage: pnpm sim [options]

Plays the same seeded games with each policy and compares their win rates.

  --board <name|RxCxM>   easy, normal, difficult, or rows x cols x mines,
                         e.g. 30x30x180 (default: difficult)
  --start <tile|area>    what the first click is protected from: a mine
                         under it, or a mine under it or next to it, which
                         leaves room for fewer mines (default: tile)
  --games <n>            games per policy (default: 2000)
  --seed <n>             seed of the first game (default: 1)
  --policies <a,b,...>   policies to play; the others are compared with the
                         first (default: all of them). random-at-R-C and
                         trade-at-R-C open row R, column C (from 0) first
  --threads <n>          worker threads (default: every logical core)
  --budget <n>           the solver's node budget (default: the solver's own)
  --json                 print the results as JSON
  --list                 list the policies
  --help                 show this text`;

function integer(
  name: string,
  text: string,
  low: number,
  high: number,
): number {
  const value = Number(text);
  if (!/^\d+$/.test(text) || !Number.isSafeInteger(value)) {
    throw new UsageError(`--${name} must be a whole number, got "${text}"`);
  }
  if (value < low || value > high) {
    throw new UsageError(
      `--${name} must be from ${low} to ${high}, got ${text}`,
    );
  }
  return value;
}

function startRule(text: string): StartRule {
  if (!START_RULES.includes(text as StartRule)) {
    throw new UsageError(
      `--start must be ${START_RULES.join(' or ')}, got "${text}"`,
    );
  }
  return text as StartRule;
}

function board(text: string, start: StartRule): BoardConfig {
  const preset = BOARDS.get(text);
  if (preset !== undefined) return preset;
  const match = /^(\d+)x(\d+)x(\d+)$/.exec(text);
  if (match === null) {
    throw new UsageError(
      `--board must be ${[...BOARDS.keys()].join(', ')} or ROWSxCOLSxMINES, got "${text}"`,
    );
  }
  const config = {
    rows: Number(match[1]),
    cols: Number(match[2]),
    mines: Number(match[3]),
  };
  try {
    createGame(config, 0, start);
  } catch (error) {
    throw new UsageError(
      `--board ${text} with --start ${start}: ${(error as Error).message}`,
    );
  }
  return config;
}

function policies(text: string | undefined, config: BoardConfig): string[] {
  if (text === undefined) return [...POLICIES.keys()];
  const names = text.split(',').map((name) => name.trim());
  for (const name of names) {
    if (policyNamed(name) === undefined) {
      throw new UsageError(
        `unknown policy "${name}"; there are: ${[...POLICIES.keys()].join(', ')}`,
      );
    }
    const at = openingOf(name);
    if (at !== null && (at.row >= config.rows || at.col >= config.cols)) {
      throw new UsageError(
        `policy "${name}" opens a tile that is not on a ${config.rows}x${config.cols} board`,
      );
    }
  }
  if (new Set(names).size !== names.length) {
    throw new UsageError('--policies names a policy twice');
  }
  return names;
}

/** Reads the arguments after the program name. Throws `UsageError`. */
export function parseOptions(
  args: readonly string[],
  defaultThreads: number,
): Command {
  let values;
  try {
    ({ values } = parseArgs({
      args: [...args],
      strict: true,
      allowPositionals: false,
      options: {
        board: { type: 'string', default: 'difficult' },
        start: { type: 'string', default: 'tile' },
        games: { type: 'string', default: '2000' },
        seed: { type: 'string', default: '1' },
        policies: { type: 'string' },
        threads: { type: 'string' },
        budget: { type: 'string' },
        json: { type: 'boolean', default: false },
        list: { type: 'boolean', default: false },
        help: { type: 'boolean', default: false },
      },
    }));
  } catch (error) {
    throw new UsageError((error as Error).message);
  }
  if (values.help) return { kind: 'help' };
  if (values.list) return { kind: 'list' };

  const games = integer('games', values.games, 1, 10_000_000);
  const firstSeed = integer('seed', values.seed, 0, MAX_SEED);
  if (firstSeed + games - 1 > MAX_SEED) {
    throw new UsageError(
      `--seed ${firstSeed} leaves no room for ${games} games below ${MAX_SEED}`,
    );
  }
  const start = startRule(values.start);
  const config = board(values.board, start);
  return {
    kind: 'run',
    options: {
      config,
      start,
      games,
      firstSeed,
      policies: policies(values.policies, config),
      threads:
        values.threads === undefined
          ? defaultThreads
          : integer('threads', values.threads, 1, 1024),
      nodeBudget:
        values.budget === undefined
          ? undefined
          : integer('budget', values.budget, 0, Number.MAX_SAFE_INTEGER),
      json: values.json,
    },
  };
}

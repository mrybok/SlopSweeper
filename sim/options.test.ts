import { describe, expect, it } from 'vitest';
import { POLICIES } from '../src/core/policy';
import { parseOptions, UsageError } from './options';
import type { SimOptions } from './options';

function run(...args: string[]): SimOptions {
  const command = parseOptions(args, 8);
  if (command.kind !== 'run') throw new Error(`got ${command.kind}`);
  return command.options;
}

function usageError(...args: string[]): string {
  try {
    parseOptions(args, 8);
  } catch (error) {
    expect(error).toBeInstanceOf(UsageError);
    return (error as Error).message;
  }
  throw new Error('no error was thrown');
}

describe('parseOptions', () => {
  it('defaults to every policy on the difficult board', () => {
    expect(run()).toEqual({
      config: { rows: 16, cols: 30, mines: 99 },
      start: 'tile',
      games: 2000,
      firstSeed: 1,
      policies: [...POLICIES.keys()],
      threads: 8,
      nodeBudget: undefined,
      json: false,
    });
  });

  it('reads every option', () => {
    expect(
      run(
        '--board=easy',
        '--start=area',
        '--games=50',
        '--seed=7',
        '--policies=random, first',
        '--threads',
        '3',
        '--budget',
        '1000',
        '--json',
      ),
    ).toEqual({
      config: { rows: 9, cols: 9, mines: 10 },
      start: 'area',
      games: 50,
      firstSeed: 7,
      policies: ['random', 'first'],
      threads: 3,
      nodeBudget: 1000,
      json: true,
    });
  });

  it('takes a board as rows x cols x mines', () => {
    expect(run('--board', '30x30x180').config).toEqual({
      rows: 30,
      cols: 30,
      mines: 180,
    });
    expect(run('--board', 'normal').config).toEqual({
      rows: 16,
      cols: 16,
      mines: 40,
    });
  });

  it('holds a board to the mines the first click leaves room for', () => {
    expect(run('--board', '5x6x29').config.mines).toBe(29);
    expect(run('--board', '5x6x21', '--start', 'area').config.mines).toBe(21);
    expect(usageError('--board', '5x6x22', '--start', 'area')).toMatch(
      /--board 5x6x22 with --start area: mines must be an integer from 0 to 21/,
    );
    expect(usageError('--start', 'zero')).toMatch(
      /--start must be tile or area, got "zero"/,
    );
  });

  it('recognises --help and --list before anything else', () => {
    expect(parseOptions(['--help', '--games', 'x'], 8)).toEqual({
      kind: 'help',
    });
    expect(parseOptions(['--list'], 8)).toEqual({ kind: 'list' });
  });

  it('explains what is wrong with the arguments', () => {
    expect(usageError('--games', '0')).toMatch(/--games must be from 1/);
    expect(usageError('--games', '1e3')).toMatch(/whole number/);
    expect(usageError('--games', '-5')).toMatch(/whole number|argument/);
    expect(usageError('--threads', '0')).toMatch(/--threads must be from 1/);
    expect(usageError('--board', 'huge')).toMatch(/easy, normal, difficult/);
    expect(usageError('--board', '3x3x9')).toMatch(/mines must be/);
    expect(usageError('--board', '0x3x1')).toMatch(/rows must be/);
    expect(usageError('--policies', 'first,best')).toMatch(
      /unknown policy "best".*first, random, centre/,
    );
    expect(usageError('--policies', 'first,first')).toMatch(/twice/);
    expect(usageError('--policies', 'random-at-16-0')).toMatch(
      /not on a 16x30 board/,
    );
    expect(usageError('--policies', 'trade-at-0-30')).toMatch(/not on a/);
    expect(usageError('--policies', 'first-at-0-0')).toMatch(/unknown policy/);
    expect(usageError('--speed', '9')).toMatch(/speed/);
    expect(usageError('extra')).toMatch(/extra/);
  });

  it('keeps every seed within 32 bits', () => {
    expect(run('--seed', '4294967295', '--games', '1').firstSeed).toBe(
      4294967295,
    );
    expect(usageError('--seed', '4294967295', '--games', '2')).toMatch(
      /no room/,
    );
    expect(usageError('--seed', '4294967296')).toMatch(/--seed must be from 0/);
  });
});

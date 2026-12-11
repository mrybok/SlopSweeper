import { describe, expect, it } from 'vitest';
import { solve } from '../core/solver';
import { CLOSED, FLAGGED } from '../core/types';
import { getBestTime, recordTime } from './bestTimes';
import { getTally, recordResult, RESULTS_STORAGE_KEY } from './results';
import { TIME_LIMIT_MS } from './time';
import {
  manualClient,
  settle,
  TWO_MINES,
  UNCERTAIN,
  TIED,
  setup,
} from './testing/session';

// After opening tile 5 (a 2, with both mines beside it) tiles 3, 7 and 11
// are provably safe. With those open, tile 1 is.
const SAFE_APART = ['*.*.', '....', '....'];

describe('GameSession having the solver play', () => {
  it('opens every tile proven safe as one move, and marks the game', async () => {
    const { calls, hints, client } = manualClient();
    const { session } = setup(SAFE_APART, client);
    session.reveal(5);
    calls[0]!.resolve(solve(calls[0]!.view));
    await settle();
    expect(session.solver!.safe).toEqual([3, 7, 11]);
    expect(session.cheated).toBe(false);

    session.autoMove();
    const cells = session.view.cells;
    expect([cells[3], cells[7], cells[11]]).toEqual([1, 1, 0]);
    expect(cells[1]).toBe(CLOSED);
    expect(session.status).toBe('playing');
    expect(session.cheated).toBe(true);
    // One move, so one solve, and no hint was needed.
    expect(calls).toHaveLength(2);
    expect(hints).toHaveLength(0);

    // Until that solve answers, the old answer has nothing left to open, so
    // a hint is asked for, of the position as it is.
    const game = session.game;
    session.autoMove();
    expect(session.game).toBe(game);
    expect(calls).toHaveLength(2);
    expect(hints).toHaveLength(1);
    expect(hints[0]!.view).toEqual(session.view);

    // The answer proves a tile safe, which is opened without the hint.
    calls[1]!.resolve(solve(calls[1]!.view));
    await settle();
    session.autoMove();
    expect(session.view.cells[1]).toBe(2);
    expect(session.status).toBe('won');
  });

  it('leaves a flagged tile closed, as a click does', async () => {
    const { session } = setup(SAFE_APART);
    session.reveal(5);
    await settle();
    session.toggleFlag(7);
    session.autoMove();
    const cells = session.view.cells;
    expect([cells[3], cells[7], cells[11]]).toEqual([1, FLAGGED, 0]);
  });

  it('with no tile proven safe, shows a hint, and opens it when called again', async () => {
    const { hints, client } = manualClient();
    const { session } = setup(TIED, client);
    session.reveal(0);
    const game = session.game;

    session.autoMove();
    expect(session.game).toBe(game);
    expect(session.cheated).toBe(true);
    expect(hints).toHaveLength(1);
    // Nothing to open until the hint is there, and it is asked for once.
    session.autoMove();
    expect(session.game).toBe(game);
    expect(hints).toHaveLength(1);

    hints[0]!.resolve([2, 6]);
    await settle();
    expect(session.hint).toBe(2);
    expect(session.game).toBe(game);

    session.autoMove();
    expect(session.view.cells[2]).toBe(2);
    expect(session.hint).toBeNull();
    expect(session.status).toBe('playing');
  });

  it('opens a hint that was asked for with Enter', async () => {
    const { session } = setup(TIED);
    session.reveal(0);
    await settle();
    session.requestHint();
    await settle();
    expect(session.hint).toBe(2);
    expect(session.cheated).toBe(false);
    session.autoMove();
    expect(session.view.cells[2]).toBe(2);
    expect(session.cheated).toBe(true);
  });

  it('opens the hinted tile even when it is a mine', async () => {
    const { session, storage } = setup(UNCERTAIN);
    session.reveal(1);
    session.reveal(3);
    await settle();
    expect(session.solver!.safe).toEqual([]);
    session.autoMove();
    await settle();
    // The least likely mine, and a mine all the same.
    expect(session.hint).toBe(2);
    session.autoMove();
    expect(session.status).toBe('lost');
    expect(session.outcome).toMatchObject({
      status: 'lost',
      cheated: true,
      tally: { won: 0, lost: 0 },
    });
    expect(getTally('1x7x3+hint', storage)).toEqual({ won: 0, lost: 0 });
  });

  it('plays from the first move: a corner is hinted, then opened', () => {
    const { session, setRandom, running } = setup(TWO_MINES);
    setRandom(0.6);
    session.autoMove();
    expect(session.status).toBe('ready');
    expect(session.hint).toBe(6);
    expect(session.cheated).toBe(true);
    expect(running()).toBe(0);

    session.autoMove();
    expect(session.status).toBe('playing');
    expect(session.view.cells[6]).toBe(0);
    expect(running()).toBe(1);
  });

  it('picks another tile when the hinted one was flagged since', async () => {
    const { hints, client } = manualClient();
    const { session } = setup(TIED, client);
    session.reveal(0);
    session.autoMove();
    hints[0]!.resolve([2, 6]);
    await settle();
    expect(session.hint).toBe(2);

    session.toggleFlag(2);
    const game = session.game;
    session.autoMove();
    expect(session.game).toBe(game);
    // The flag changed the tiles to choose from, so the worker is asked.
    expect(hints).toHaveLength(2);
    hints[1]!.resolve([6]);
    await settle();
    expect(session.hint).toBe(6);
    session.autoMove();
    expect(session.view.cells[2]).toBe(FLAGGED);
    expect(session.view.cells[6]).not.toBe(CLOSED);
  });

  it('does nothing, and marks nothing, with solver help off', async () => {
    const { hints, client } = manualClient();
    const { session } = setup(SAFE_APART, client, { assist: 'off' });
    session.autoMove();
    expect(session.hint).toBeNull();
    session.reveal(5);
    const game = session.game;
    session.autoMove();
    expect(session.game).toBe(game);
    expect(session.cheated).toBe(false);
    expect(hints).toHaveLength(0);
  });

  it('does nothing once the game is over', () => {
    const { session } = setup(TWO_MINES);
    session.reveal(7);
    session.reveal(1);
    expect(session.status).toBe('won');
    session.autoMove();
    expect(session.cheated).toBe(false);
    expect(session.outcome).toMatchObject({ cheated: false });
  });

  it('keeps no time and counts no win for a game it played in', async () => {
    const { session, advance, storage } = setup(TWO_MINES);
    recordTime('3x3x2', 50_000, storage);
    recordResult('3x3x2', false, storage);
    session.reveal(7);
    await settle();
    advance(12_300);
    session.autoMove();
    expect(session.status).toBe('won');
    expect(session.outcome).toEqual({
      status: 'won',
      timeMs: 12_300,
      assist: 'full',
      hinted: false,
      hints: 0,
      // What the games played by hand left, which this one is not among.
      bestMs: 50_000,
      isNewBest: false,
      tally: { won: 0, lost: 1 },
      cheated: true,
      verdict: null,
    });
    expect(getBestTime('3x3x2', storage)).toBe(50_000);
    expect(getTally('3x3x2', storage)).toEqual({ won: 0, lost: 1 });
  });

  it('counts no loss for it either, and starts the next game unmarked', async () => {
    const { session, storage } = setup(SAFE_APART);
    session.reveal(5);
    await settle();
    session.autoMove();
    session.reveal(0);
    expect(session.outcome).toMatchObject({
      status: 'lost',
      cheated: true,
      tally: { won: 0, lost: 0 },
    });
    expect(getTally('3x4x2', storage)).toEqual({ won: 0, lost: 0 });

    session.newGame();
    expect(session.cheated).toBe(false);
    session.reveal(5);
    session.reveal(0);
    expect(session.outcome).toMatchObject({
      status: 'lost',
      cheated: false,
      tally: { won: 0, lost: 1 },
    });
  });

  it('counts nothing at the time limit either', async () => {
    const { session, advance, storage } = setup(TIED);
    session.reveal(0);
    await settle();
    session.autoMove();
    advance(TIME_LIMIT_MS);
    expect(session.outcome).toMatchObject({ status: 'lost', cheated: true });
    expect(storage.getItem(RESULTS_STORAGE_KEY)).toBeNull();
  });
});

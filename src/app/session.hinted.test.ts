import { describe, expect, it } from 'vitest';
import { solve } from '../core/solver';
import { CLOSED, FLAGGED } from '../core/types';
import {
  getBestTime,
  recordTime,
  STORAGE_KEY as BEST_TIMES_STORAGE_KEY,
} from './bestTimes';
import { getTally, recordResult, RESULTS_STORAGE_KEY } from './results';
import {
  manualClient,
  instantClient,
  settle,
  TWO_MINES,
  TIED,
  setup,
} from './testing/session';

describe('GameSession games with a hint', () => {
  it('marks a game when a hint shows, not when one is only asked for', async () => {
    const { hints, client } = manualClient();
    const { session } = setup(TIED, client);
    session.reveal(0);
    session.requestHint();
    expect(session.hinted).toBe(false);
    // A move overtakes the answer: no hint was seen.
    session.reveal(2);
    hints[0]!.resolve([2, 6]);
    await settle();
    expect(session.hinted).toBe(false);

    session.requestHint();
    hints[1]!.resolve([6]);
    await settle();
    expect(session.hint).toBe(6);
    expect(session.hinted).toBe(true);
    // It stays marked when the hint is gone.
    session.toggleFlag(7);
    session.setSafety(40);
    expect(session.hint).toBeNull();
    expect(session.hinted).toBe(true);

    session.newGame();
    expect(session.hinted).toBe(false);
  });

  it('is not marked by a hint that found no tile', async () => {
    const { session } = setup(TWO_MINES);
    session.reveal(7);
    await settle();
    // Tiles 0 and 2 are flagged mines; flag the safe one too.
    session.toggleFlag(1);
    session.requestHint();
    await settle();
    expect(session.hint).toBeNull();
    expect(session.hinted).toBe(false);
  });

  it('counts the hints shown in a game, asking again included', async () => {
    const { session, storage } = setup(TIED);
    expect(session.hints).toBe(0);
    // Before the first move: a corner, at once.
    session.requestHint();
    expect(session.hints).toBe(1);
    session.reveal(0);
    await settle();
    session.requestHint();
    await settle();
    expect(session.hint).not.toBeNull();
    expect(session.hints).toBe(2);
    // Asking again in the same position picks again: another hint.
    session.requestHint();
    session.requestHint();
    expect(session.hints).toBe(4);

    session.reveal(session.hint!);
    await settle();
    while (session.outcome === null) {
      session.autoMove();
      await settle();
    }
    // The solver's own play asks for its hints the same way.
    expect(session.outcome.hints).toBeGreaterThanOrEqual(4);
    expect(session.outcome.hints).toBe(session.hints);
    // The number is the result's alone: nothing of it is stored.
    for (const key of [RESULTS_STORAGE_KEY, BEST_TIMES_STORAGE_KEY]) {
      expect(storage.getItem(key) ?? '').not.toMatch(/hints/);
    }

    session.newGame();
    expect(session.hints).toBe(0);
    expect(session.hinted).toBe(false);
  });

  it('does not count a hint that was only asked for, or found no tile', async () => {
    const { hints, client } = manualClient();
    const { session } = setup(TIED, client);
    session.reveal(0);
    session.requestHint();
    // Asked again while the first is on its way: still one question.
    session.requestHint();
    expect(hints).toHaveLength(1);
    expect(session.hints).toBe(0);
    session.reveal(2);
    hints[0]!.resolve([2, 6]);
    await settle();
    expect(session.hints).toBe(0);
  });

  it('gives hints with hints only, and shows nothing else of the solver', async () => {
    const { calls, client } = manualClient();
    const { session } = setup(TWO_MINES, client, { assist: 'hints' });
    session.reveal(7);
    // The tiles show no figure, so the chances behind one are not asked for.
    expect(calls[0]!.progress).toBe(false);
    calls[0]!.resolve(solve(calls[0]!.view));
    await settle();
    expect(session.solver?.mines).toEqual([0, 2]);
    expect(session.view.cells[0]).toBe(CLOSED);
    expect(session.minesRemaining).toBe(2);
    expect(session.progress).toBeNull();
  });

  it('keeps the times and the games of games with a hint apart', async () => {
    const { session, advance, storage } = setup(TWO_MINES);
    const play = async (ms: number, hint: boolean, last = 1) => {
      session.newGame();
      session.reveal(7);
      await settle();
      if (hint) {
        session.requestHint();
        await settle();
      }
      advance(ms);
      // The mines were flagged for the player; a flagged tile does not open.
      if (session.view.cells[last] === FLAGGED) session.toggleFlag(last);
      session.reveal(last);
      return session.outcome;
    };
    expect(await play(30_000, false)).toMatchObject({
      hinted: false,
      bestMs: 30_000,
      isNewBest: true,
      tally: { won: 1, lost: 0 },
    });
    // Faster games with a hint leave that time standing.
    expect(await play(10_000, true)).toMatchObject({
      hinted: true,
      bestMs: 10_000,
      isNewBest: true,
      tally: { won: 1, lost: 0 },
    });
    expect(await play(5000, true, 0)).toMatchObject({
      status: 'lost',
      hinted: true,
      bestMs: 10_000,
      tally: { won: 1, lost: 1 },
    });
    expect(await play(40_000, false)).toMatchObject({
      hinted: false,
      bestMs: 30_000,
      isNewBest: false,
      tally: { won: 2, lost: 0 },
    });

    expect(getBestTime('3x3x2', storage)).toBe(30_000);
    expect(getBestTime('3x3x2+hint', storage)).toBe(10_000);
    expect(getTally('3x3x2', storage)).toEqual({ won: 2, lost: 0 });
    expect(getTally('3x3x2+hint', storage)).toEqual({ won: 1, lost: 1 });
  });

  it('keeps them apart at every level of help', async () => {
    const { session, storage } = setup(TWO_MINES, instantClient, {
      assist: 'hints',
    });
    session.reveal(7);
    await settle();
    session.requestHint();
    await settle();
    session.reveal(1);
    expect(session.outcome).toMatchObject({ assist: 'hints', hinted: true });
    expect(getBestTime('3x3x2:hints+hint', storage)).not.toBeNull();
    expect(getBestTime('3x3x2:hints', storage)).toBeNull();
    expect(getTally('3x3x2:hints+hint', storage)).toEqual({
      won: 1,
      lost: 0,
    });
  });

  it('counts a hint before the first move, and the help it was shown at', () => {
    const { session } = setup(TWO_MINES, instantClient, { assist: 'hints' });
    session.requestHint();
    expect(session.hint).not.toBeNull();
    expect(session.hinted).toBe(true);
    // No longer free to lower: a hint is help, and it has been shown.
    session.setAssist('off');
    expect(session.hint).toBeNull();
    expect(session.assistUsed).toBe('hints');
    session.setAssist('full');
    expect(session.assistUsed).toBe('full');

    session.reveal(7);
    session.reveal(1);
    expect(session.outcome).toMatchObject({
      assist: 'full',
      hinted: true,
      hints: 1,
    });
  });

  it('resets the time and the games of games like the finished one only', async () => {
    const { session, storage } = setup(TWO_MINES);
    recordTime('3x3x2', 50_000, storage);
    recordResult('3x3x2', true, storage);
    session.reveal(7);
    await settle();
    session.requestHint();
    await settle();
    session.reveal(1);
    expect(session.outcome).toMatchObject({ hinted: true, isNewBest: true });

    // A new game has begun to be set up, which changes nothing of this.
    session.resetBestTime();
    session.resetTally();
    expect(session.outcome).toMatchObject({
      bestMs: null,
      tally: { won: 0, lost: 0 },
    });
    expect(getBestTime('3x3x2+hint', storage)).toBeNull();
    expect(getTally('3x3x2+hint', storage)).toEqual({ won: 0, lost: 0 });
    expect(getBestTime('3x3x2', storage)).toBe(50_000);
    expect(getTally('3x3x2', storage)).toEqual({ won: 1, lost: 0 });
  });
});

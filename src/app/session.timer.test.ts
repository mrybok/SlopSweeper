import { describe, expect, it } from 'vitest';
import { solve } from '../core/solver';
import { CLOSED, MINE } from '../core/types';
import { getBestTime, recordTime } from './bestTimes';
import { TIME_LIMIT_MS } from './time';
import {
  manualClient,
  settle,
  TWO_MINES,
  ONE_CLICK,
  UNCERTAIN,
  setup,
} from './testing/session';

describe('GameSession timer and outcome', () => {
  it('starts timing on the first reveal and ticks once a second', () => {
    const { session, advance, running } = setup(UNCERTAIN);
    advance(30_000);
    expect(session.elapsedMs).toBe(0);
    session.toggleFlag(0);
    expect(running()).toBe(0);

    session.reveal(1);
    expect(running()).toBe(1);
    advance(999);
    expect(session.timeText).toBe('00:00');
    advance(1);
    expect(session.timeText).toBe('00:01');
    advance(75_000);
    expect(session.timeText).toBe('01:16');
  });

  it('stops on a win and reports the time as a new best', () => {
    const { session, advance, running, storage } = setup(TWO_MINES);
    session.reveal(7);
    advance(12_300);
    session.reveal(1);
    expect(session.status).toBe('won');
    expect(running()).toBe(0);
    expect(session.outcome).toEqual({
      status: 'won',
      timeMs: 12_300,
      assist: 'full',
      hinted: false,
      hints: 0,
      bestMs: 12_300,
      isNewBest: true,
      tally: { won: 1, lost: 0 },
      cheated: false,
      verdict: null,
    });
    expect(session.elapsedMs).toBe(12_300);
    expect(getBestTime('3x3x2', storage)).toBe(12_300);

    advance(60_000);
    expect(session.elapsedMs).toBe(12_300);
  });

  it('compares later wins with the best time', () => {
    const { session, advance } = setup(TWO_MINES);
    const win = (ms: number) => {
      session.newGame();
      session.reveal(7);
      advance(ms);
      session.reveal(1);
      return session.outcome;
    };
    expect(win(20_000)).toMatchObject({ bestMs: 20_000, isNewBest: true });
    expect(win(30_000)).toMatchObject({
      timeMs: 30_000,
      bestMs: 20_000,
      isNewBest: false,
    });
    expect(win(8000)).toMatchObject({ bestMs: 8000, isNewBest: true });
  });

  it('reports a loss with the standing best time and records nothing', () => {
    const { session, advance, storage, running } = setup(TWO_MINES);
    recordTime('3x3x2', 9000, storage);
    session.reveal(7);
    advance(4000);
    session.reveal(0);
    expect(session.status).toBe('lost');
    expect(running()).toBe(0);
    expect(session.outcome).toEqual({
      status: 'lost',
      timeMs: 4000,
      assist: 'full',
      hinted: false,
      hints: 0,
      bestMs: 9000,
      isNewBest: false,
      tally: { won: 0, lost: 1 },
      cheated: false,
      // The move was made before the solver had answered.
      verdict: 'pending',
    });
    expect(getBestTime('3x3x2', storage)).toBe(9000);
    expect(session.view.cells[2]).toBe(MINE);
  });

  it('reports a loss with no best time when there is none', () => {
    const { session } = setup(TWO_MINES);
    session.reveal(7);
    session.reveal(0);
    expect(session.outcome).toMatchObject({ status: 'lost', bestMs: null });
  });

  it('handles a game won by its first click', () => {
    const { session, running } = setup(ONE_CLICK);
    session.reveal(8);
    expect(session.status).toBe('won');
    expect(running()).toBe(0);
    expect(session.outcome).toMatchObject({ timeMs: 0, isNewBest: true });
  });

  it('abandons the solver when the game ends', async () => {
    const { calls, log, client } = manualClient();
    const { session } = setup(TWO_MINES, client);
    session.reveal(7);
    session.reveal(1);
    expect(session.status).toBe('won');
    expect(log.cancelled).toBe(1);
    expect(session.solving).toBe(false);
    // The answer to the last question arrives too late to matter.
    calls[0]!.resolve(solve(calls[0]!.view));
    await settle();
    expect(session.solver).toBeNull();
    expect(session.view.cells[0]).toBe(CLOSED);
  });

  it('forces a loss at 59:59', async () => {
    const { session, advance, running } = setup(UNCERTAIN);
    session.reveal(1);
    await settle();
    session.requestHint();
    await settle();
    expect(session.hint).not.toBeNull();
    advance(TIME_LIMIT_MS - 1000);
    expect(session.status).toBe('playing');
    expect(session.timeText).toBe('59:58');
    advance(1000);
    expect(session.status).toBe('lost');
    expect(session.timeText).toBe('59:59');
    expect(session.outcome).toMatchObject({
      status: 'lost',
      timeMs: TIME_LIMIT_MS,
    });
    expect(running()).toBe(0);
    // The hint that was showing went with the game.
    expect(session.hint).toBeNull();
    // The mines are shown, as after any loss.
    expect(session.view.cells[2]).toBe(MINE);

    // Moves after the end do nothing.
    session.reveal(0);
    expect(session.view.cells[0]).toBe(CLOSED);
  });

  it('resets the best time of the current board only', () => {
    const { session, storage } = setup(TWO_MINES);
    recordTime('9x9x10', 50_000, storage);
    session.reveal(7);
    session.reveal(1);
    expect(session.outcome?.isNewBest).toBe(true);

    session.resetBestTime();
    expect(session.outcome).toMatchObject({ bestMs: null, isNewBest: false });
    expect(getBestTime('3x3x2', storage)).toBeNull();
    expect(getBestTime('9x9x10', storage)).toBe(50_000);
  });

  it('dispose stops the timer and the solver client', async () => {
    const { calls, log, client } = manualClient();
    const { session, running } = setup(UNCERTAIN, client);
    session.reveal(1);
    session.dispose();
    expect(running()).toBe(0);
    expect(log.disposed).toBe(1);
    calls[0]!.resolve(solve(calls[0]!.view));
    await settle();
    expect(session.solver).toBeNull();
  });
});

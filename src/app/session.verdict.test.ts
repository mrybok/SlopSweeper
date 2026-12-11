import { describe, expect, it } from 'vitest';
import { solve } from '../core/solver';
import { CLOSED } from '../core/types';
import { TIME_LIMIT_MS } from './time';
import {
  TIED,
  TWO_MINES,
  UNCERTAIN,
  manualClient,
  settle,
  setup,
} from './testing/session';

/**
 * The verdict on opening the corner 7 of `TIED` after tile 0. Tiles 2, 3, 6
 * and 7 are mines one time in four then; 2 and 6 always prove another tile
 * safe, the corners never. 5 and 7 are the mines.
 */
async function lose(assist: 'chances' | 'full', safety: number) {
  const { session } = setup(TIED, undefined, { assist, safety });
  session.reveal(0);
  await settle();
  session.reveal(7);
  return session.outcome?.verdict;
}

describe('GameSession verdict on a lost game', () => {
  it('is there with the result when the solver had answered', async () => {
    // After 1 and 3, tile 2 is a mine one time in three and every other
    // tile two in three. Tiles 2, 5 and 6 are the mines.
    const { session } = setup(UNCERTAIN, undefined, { assist: 'chances' });
    session.reveal(1);
    session.reveal(3);
    await settle();
    session.reveal(2);
    expect(session.outcome?.verdict).toMatchObject({
      kind: 'unlucky',
      weighed: false,
      safe: 0,
    });

    session.newGame();
    session.reveal(1);
    session.reveal(3);
    await settle();
    session.reveal(5);
    const verdict = session.outcome?.verdict;
    expect(verdict).toMatchObject({ kind: 'better', weighed: false });
    expect(verdict).not.toBe('pending');
    if (verdict == null || verdict === 'pending') return;
    expect(verdict.mine).toBeCloseTo(2 / 3);
    expect(verdict.best).toBeCloseTo(1 / 3);
  });

  it('has none for a game won or lost on time', async () => {
    const { session, advance } = setup(TWO_MINES);
    session.reveal(7);
    await settle();
    session.reveal(1);
    expect(session.outcome).toMatchObject({ status: 'won', verdict: null });

    session.newGame();
    session.reveal(7);
    await settle();
    advance(TIME_LIMIT_MS);
    expect(session.outcome).toMatchObject({ status: 'lost', verdict: null });
  });

  it('solves the position of a move made before the solver had answered', async () => {
    const { calls, log, client } = manualClient();
    const { session } = setup(UNCERTAIN, client, { assist: 'chances' });
    session.reveal(1);
    session.reveal(3);
    expect(calls).toHaveLength(2);
    session.reveal(5);
    expect(session.outcome?.verdict).toBe('pending');
    // The solve in flight was given up, and the position asked for again: as
    // it was before the move, and without the progress nothing shows here.
    expect(log.cancelled).toBe(1);
    expect(calls).toHaveLength(3);
    expect(calls[2]!.view.cells[5]).toBe(CLOSED);
    expect([...calls[2]!.view.cells]).toEqual([...calls[1]!.view.cells]);
    expect(calls[2]!.progress).toBe(false);
    expect(session.solving).toBe(false);

    calls[2]!.resolve(solve(calls[2]!.view));
    await settle();
    expect(session.outcome?.verdict).toMatchObject({ kind: 'better' });
    // The rest of the result is as it was, and the board's answer too.
    expect(session.outcome).toMatchObject({
      status: 'lost',
      tally: { won: 0, lost: 1 },
    });
    expect(session.solver).toBeNull();
  });

  it('has none when the worker fails', async () => {
    const { calls, client } = manualClient();
    const { session } = setup(UNCERTAIN, client);
    session.reveal(1);
    session.reveal(5);
    expect(session.outcome?.verdict).toBe('pending');
    calls[1]!.resolve(null);
    await settle();
    expect(session.outcome).toMatchObject({ status: 'lost', verdict: null });
  });

  it('drops an answer that comes after the next game has begun', async () => {
    const { calls, client } = manualClient();
    const { session } = setup(UNCERTAIN, client, { assist: 'chances' });
    session.reveal(1);
    session.reveal(5);
    const late = calls[1]!;
    session.newGame();
    session.reveal(1);
    session.reveal(2);
    expect(session.outcome?.verdict).toBe('pending');

    late.resolve(solve(late.view));
    await settle();
    expect(session.outcome?.verdict).toBe('pending');
    calls[3]!.resolve(solve(calls[3]!.view));
    await settle();
    expect(session.outcome?.verdict).toMatchObject({ kind: 'unlucky' });
  });

  it('judges a mine under the very first click, which only a made board has', async () => {
    const { session } = setup(TWO_MINES, undefined, { assist: 'chances' });
    session.reveal(7);
    await settle();
    session.newGame();
    // The answer on hand is the last game's.
    session.reveal(0);
    expect(session.outcome?.verdict).toBe('pending');
    await settle();
    expect(session.outcome?.verdict).toMatchObject({
      kind: 'unlucky',
      mine: 2 / 9,
      best: 2 / 9,
    });
  });

  it('goes by the risk where the tiles showed it, and by the chance elsewhere', async () => {
    expect(await lose('full', 87.5)).toEqual({
      kind: 'better',
      mine: 0.25,
      weighed: true,
      figure: 0.34375,
      best: 0.25,
      safe: 0,
    });
    expect(await lose('full', 100)).toMatchObject({
      kind: 'unlucky',
      weighed: false,
      figure: 0.25,
    });
    expect(await lose('chances', 87.5)).toMatchObject({
      kind: 'unlucky',
      weighed: false,
      figure: 0.25,
    });
  });

  it('leaves out the progress of a level that no longer shows the risk', async () => {
    const { session } = setup(TIED);
    session.reveal(0);
    await settle();
    expect(session.progress).not.toBeNull();
    session.setAssist('chances');
    session.reveal(7);
    expect(session.outcome?.verdict).toMatchObject({
      kind: 'unlucky',
      weighed: false,
    });
  });

  it('waits for the progress that was asked for and has not come', async () => {
    const { calls, client } = manualClient();
    const { session } = setup(TIED, client, { safety: 100 });
    session.reveal(0);
    calls[0]!.resolve(solve(calls[0]!.view));
    await settle();
    // The figures are weighed from now on: the position is solved again.
    session.setSafety(87.5);
    expect(calls).toHaveLength(2);
    session.reveal(7);
    expect(session.outcome?.verdict).toBe('pending');
    expect(calls).toHaveLength(3);
    expect(calls[2]!.progress).toBe(true);
    expect(calls[2]!.view.cells[7]).toBe(CLOSED);

    const progress = new Float64Array(8).fill(Number.NaN);
    [1, 4, 5].forEach((tile) => (progress[tile] = 0));
    [2, 6].forEach((tile) => (progress[tile] = 0.75));
    [3, 7].forEach((tile) => (progress[tile] = 0));
    calls[2]!.resolve(solve(calls[2]!.view), progress);
    await settle();
    expect(session.outcome?.verdict).toMatchObject({
      kind: 'better',
      weighed: true,
      figure: 0.34375,
      best: 0.25,
    });
  });

  it('knows the tile of the hint', async () => {
    const { calls, hints, client } = manualClient();
    const { session } = setup(UNCERTAIN, client, { assist: 'hints' });
    session.reveal(1);
    session.reveal(3);
    calls[1]!.resolve(solve(calls[1]!.view));
    await settle();
    session.requestHint();
    hints[0]!.resolve([5]);
    await settle();
    expect(session.hint).toBe(5);
    session.reveal(5);
    expect(session.outcome?.verdict).toMatchObject({ kind: 'hint' });

    // Another tile than the one the hint showed.
    session.newGame();
    session.reveal(1);
    session.reveal(3);
    calls[3]!.resolve(solve(calls[3]!.view));
    await settle();
    session.requestHint();
    hints[1]!.resolve([5]);
    await settle();
    session.reveal(6);
    expect(session.outcome?.verdict).toMatchObject({ kind: 'better' });
  });

  it('judges the move the solver made for the player too', async () => {
    const { calls, hints, client } = manualClient();
    const { session } = setup(UNCERTAIN, client, { assist: 'hints' });
    session.reveal(1);
    session.reveal(3);
    calls[1]!.resolve(solve(calls[1]!.view));
    await settle();
    session.autoMove();
    hints[0]!.resolve([5]);
    await settle();
    session.autoMove();
    expect(session.outcome).toMatchObject({
      status: 'lost',
      cheated: true,
      verdict: { kind: 'hint' },
    });
  });

  it('keeps the verdict when the records are forgotten', async () => {
    const { session } = setup(UNCERTAIN, undefined, { assist: 'chances' });
    session.reveal(1);
    session.reveal(3);
    await settle();
    session.reveal(2);
    session.resetRecords();
    expect(session.outcome).toMatchObject({
      tally: { won: 0, lost: 0 },
      verdict: { kind: 'unlucky' },
    });
  });
});

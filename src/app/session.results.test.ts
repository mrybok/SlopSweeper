import { describe, expect, it } from 'vitest';
import { ASSIST_STORAGE_KEY } from './assist';
import {
  getBestTime,
  recordTime,
  STORAGE_KEY as BEST_TIMES_STORAGE_KEY,
} from './bestTimes';
import { getTally, recordResult, RESULTS_STORAGE_KEY } from './results';
import { SAFETY_STORAGE_KEY } from './safety';
import { THEME_STORAGE_KEY } from './theme';
import { TIME_LIMIT_MS } from './time';
import { TWO_MINES, UNCERTAIN, setup } from './testing/session';

describe('GameSession games won and lost', () => {
  it('counts every game that ends, and none that is given up', () => {
    const { session, storage } = setup(TWO_MINES);
    const play = (last: number) => {
      session.newGame();
      session.reveal(7);
      session.reveal(last);
      return session.outcome?.tally;
    };
    expect(play(1)).toEqual({ won: 1, lost: 0 });
    expect(play(0)).toEqual({ won: 1, lost: 1 });
    expect(play(0)).toEqual({ won: 1, lost: 2 });

    // A game left for a new one has no result.
    session.newGame();
    session.reveal(7);
    session.newGame();
    expect(getTally('3x3x2', storage)).toEqual({ won: 1, lost: 2 });
    expect(play(1)).toEqual({ won: 2, lost: 2 });
  });

  it('goes on from the games of earlier visits', () => {
    const { session, storage } = setup(TWO_MINES);
    recordResult('3x3x2', true, storage);
    recordResult('3x3x2', false, storage);
    session.reveal(7);
    session.reveal(1);
    expect(session.outcome?.tally).toEqual({ won: 2, lost: 1 });
  });

  it('counts a game lost at the time limit as lost', () => {
    const { session, advance } = setup(UNCERTAIN);
    session.reveal(1);
    advance(TIME_LIMIT_MS);
    expect(session.outcome).toMatchObject({
      status: 'lost',
      tally: { won: 0, lost: 1 },
    });
  });

  it('counts each board and each level of help apart', () => {
    const { session, storage } = setup(TWO_MINES);
    const play = (last: number) => {
      session.newGame();
      session.reveal(7);
      session.reveal(last);
      return session.outcome?.tally;
    };
    session.setAssist('off');
    expect(play(0)).toEqual({ won: 0, lost: 1 });
    session.setAssist('full');
    expect(play(1)).toEqual({ won: 1, lost: 0 });
    session.setAssist('off');
    expect(play(1)).toEqual({ won: 1, lost: 1 });

    expect(getTally('3x3x2:off', storage)).toEqual({ won: 1, lost: 1 });
    expect(getTally('3x3x2', storage)).toEqual({ won: 1, lost: 0 });
    expect(getTally('9x9x10', storage)).toEqual({ won: 0, lost: 0 });
  });

  it('counts a game under the most help that was on during it', () => {
    const { session, storage } = setup(TWO_MINES);
    session.setAssist('off');
    session.reveal(7);
    session.setAssist('hints');
    session.setAssist('off');
    session.reveal(0);
    expect(session.outcome).toMatchObject({
      assist: 'hints',
      tally: { won: 0, lost: 1 },
    });
    expect(getTally('3x3x2:hints', storage)).toEqual({
      won: 0,
      lost: 1,
    });
    expect(getTally('3x3x2:off', storage)).toEqual({ won: 0, lost: 0 });
  });

  it('forgets the games of one board and level only', () => {
    const { session, storage } = setup(TWO_MINES);
    recordResult('9x9x10', true, storage);
    recordResult('3x3x2:off', false, storage);
    session.reveal(7);
    session.reveal(1);
    expect(session.outcome?.tally).toEqual({ won: 1, lost: 0 });

    session.resetTally();
    expect(session.outcome).toMatchObject({
      status: 'won',
      tally: { won: 0, lost: 0 },
    });
    expect(getTally('3x3x2', storage)).toEqual({ won: 0, lost: 0 });
    expect(getTally('9x9x10', storage)).toEqual({ won: 1, lost: 0 });
    expect(getTally('3x3x2:off', storage)).toEqual({ won: 0, lost: 1 });
    // The best time is another matter.
    expect(session.outcome?.bestMs).not.toBeNull();
    expect(getBestTime('3x3x2', storage)).not.toBeNull();
  });

  it('forgets every record at once, and keeps the settings and the game', () => {
    const { session, storage } = setup(TWO_MINES);
    session.setAssist('hints');
    session.setSafety(70);
    session.setTheme('dark');
    session.setAssist('full');
    recordResult('9x9x10', true, storage);
    recordResult('16x16x40:off+hint+area', false, storage);
    recordTime('9x9x10', 42_000, storage);
    recordTime('16x16x40:off+hint+area', 200_000, storage);
    storage.setItem('unrelated', 'keep me');
    const settings = [
      ASSIST_STORAGE_KEY,
      SAFETY_STORAGE_KEY,
      THEME_STORAGE_KEY,
    ].map((key) => storage.getItem(key));
    expect(settings).toEqual(['full', '70', 'dark']);

    // In the middle of a game: the game goes on.
    session.reveal(7);
    const view = session.view;
    session.resetRecords();
    expect(storage.getItem(RESULTS_STORAGE_KEY)).toBeNull();
    expect(storage.getItem(BEST_TIMES_STORAGE_KEY)).toBeNull();
    expect(getTally('9x9x10', storage)).toEqual({ won: 0, lost: 0 });
    expect(getBestTime('16x16x40:off+hint+area', storage)).toBeNull();
    expect(storage.getItem('unrelated')).toBe('keep me');
    expect(
      [ASSIST_STORAGE_KEY, SAFETY_STORAGE_KEY, THEME_STORAGE_KEY].map((key) =>
        storage.getItem(key),
      ),
    ).toEqual(settings);
    expect(session.status).toBe('playing');
    expect(session.view).toEqual(view);
    expect(session.outcome).toBeNull();

    // The game that then ends is the first on record.
    session.reveal(1);
    expect(session.outcome).toMatchObject({
      status: 'won',
      isNewBest: true,
      tally: { won: 1, lost: 0 },
    });

    // With a result showing, the result shows that nothing is left.
    recordResult('9x9x10', true, storage);
    session.resetRecords();
    expect(session.outcome).toMatchObject({
      status: 'won',
      bestMs: null,
      isNewBest: false,
      tally: { won: 0, lost: 0 },
    });
    expect(storage.getItem(RESULTS_STORAGE_KEY)).toBeNull();
    expect(storage.getItem(BEST_TIMES_STORAGE_KEY)).toBeNull();
  });

  it('forgets every record without storage too', () => {
    const { session } = setup(TWO_MINES, undefined, { storage: null });
    session.reveal(7);
    session.reveal(1);
    expect(() => session.resetRecords()).not.toThrow();
    expect(session.outcome).toMatchObject({ status: 'won', bestMs: null });
  });

  it('counts nothing without storage, and still plays', () => {
    const { session } = setup(TWO_MINES, undefined, { storage: null });
    session.reveal(7);
    session.reveal(1);
    expect(session.outcome?.tally).toEqual({ won: 1, lost: 0 });
    session.newGame();
    session.reveal(7);
    session.reveal(0);
    // Nothing was kept, so each game is the first.
    expect(session.outcome?.tally).toEqual({ won: 0, lost: 1 });
  });
});

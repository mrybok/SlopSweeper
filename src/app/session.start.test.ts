import { describe, expect, it } from 'vitest';
import { FLAGGED } from '../core/types';
import { getBestTime } from './bestTimes';
import { getTally } from './results';
import { START_STORAGE_KEY } from './start';
import { memoryStorage } from './testing/storage';
import { settle, TWO_MINES, setup, onBoards } from './testing/session';

describe('GameSession first click', () => {
  it('protects the first tile alone until the player chooses otherwise', () => {
    const { session, storage } = onBoards();
    expect(session.start).toBe('tile');
    expect(session.game.start).toBe('tile');
    // Nothing is written until the player chooses.
    expect(storage.getItem(START_STORAGE_KEY)).toBeNull();
  });

  it('starts a new game under the rule chosen, and remembers it', () => {
    const { session, storage } = onBoards();
    session.reveal(40);
    expect(session.status).toBe('playing');
    session.setStart('area');
    expect(session.start).toBe('area');
    expect(session.status).toBe('ready');
    expect(session.game.start).toBe('area');
    expect(session.config).toEqual({ rows: 9, cols: 9, mines: 10 });
    expect(session.mode).toBe('easy');
    expect(storage.getItem(START_STORAGE_KEY)).toBe('area');

    // The first click is a zero now, wherever it lands.
    session.reveal(40);
    expect(session.view.cells[40]).toBe(0);
    expect(session.game.openCount).toBeGreaterThanOrEqual(9);

    const next = onBoards({ storage }).session;
    expect(next.start).toBe('area');
    expect(next.game.start).toBe('area');
    session.newGame();
    expect(session.game.start).toBe('area');
    session.playPreset('normal');
    expect(session.game.start).toBe('area');
  });

  it('leaves the game alone when the rule chosen is the one in force', () => {
    const { session, storage } = onBoards();
    session.reveal(40);
    const game = session.game;
    session.setStart('tile');
    expect(session.game).toBe(game);
    expect(storage.getItem(START_STORAGE_KEY)).toBeNull();
  });

  it('takes the rule it is given over the remembered one, and the default over nonsense', () => {
    const storage = memoryStorage();
    storage.setItem(START_STORAGE_KEY, 'area');
    expect(onBoards({ storage, start: 'tile' }).session.start).toBe('tile');
    storage.setItem(START_STORAGE_KEY, 'everything');
    expect(onBoards({ storage }).session.start).toBe('tile');
  });

  it('holds a custom board to the mines the rule leaves room for', () => {
    const { session, storage, stored } = onBoards();
    session.playCustom({ rows: 5, cols: 6, mines: 29 });
    expect(session.config.mines).toBe(29);

    // Nine tiles stay clear, so 21 mines are the most that fit.
    session.setStart('area');
    expect(session.mode).toBe('custom');
    expect(session.config).toEqual({ rows: 5, cols: 6, mines: 21 });
    expect(stored()).toEqual({ mode: 'custom', rows: 5, cols: 6, mines: 21 });
    session.playCustom({ rows: 5, cols: 6, mines: 29 });
    expect(session.config.mines).toBe(21);
    // And a board too small for a mine beside the area grows.
    session.playCustom({ rows: 2, cols: 3, mines: 1 });
    expect(session.config).toEqual({ rows: 4, cols: 4, mines: 1 });

    // What was taken off does not come back with the first rule.
    session.playCustom({ rows: 5, cols: 6, mines: 21 });
    session.setStart('tile');
    expect(session.config).toEqual({ rows: 5, cols: 6, mines: 21 });
    session.playCustom({ rows: 5, cols: 6, mines: 29 });
    expect(session.config.mines).toBe(29);
    session.playCustom({ rows: 2, cols: 3, mines: 1 });
    expect(session.config).toEqual({ rows: 2, cols: 3, mines: 1 });

    // A remembered board is held to the remembered rule.
    session.playCustom({ rows: 5, cols: 6, mines: 29 });
    storage.setItem(START_STORAGE_KEY, 'area');
    expect(onBoards({ storage }).session.config.mines).toBe(21);
  });

  it('keeps the times and the games of each rule apart', () => {
    const { session, storage, advance } = setup(TWO_MINES);
    const play = (last: number, ms: number) => {
      session.newGame();
      session.reveal(7);
      advance(ms);
      // A proven mine is flagged, and a flagged tile does not open.
      if (session.view.cells[last] === FLAGGED) session.toggleFlag(last);
      session.reveal(last);
      return session.outcome!;
    };
    expect(play(1, 5000)).toMatchObject({
      bestMs: 5000,
      tally: { won: 1, lost: 0 },
    });

    session.setStart('area');
    expect(session.outcome).toBeNull();
    expect(play(0, 1000)).toMatchObject({
      status: 'lost',
      bestMs: null,
      tally: { won: 0, lost: 1 },
    });
    expect(play(1, 9000)).toMatchObject({
      bestMs: 9000,
      isNewBest: true,
      tally: { won: 1, lost: 1 },
    });
    expect(getBestTime('3x3x2', storage)).toBe(5000);
    expect(getBestTime('3x3x2+area', storage)).toBe(9000);
    expect(getTally('3x3x2', storage)).toEqual({ won: 1, lost: 0 });
    expect(getTally('3x3x2+area', storage)).toEqual({ won: 1, lost: 1 });

    // With a hint, under the same rule: another count again.
    session.newGame();
    session.reveal(7);
    session.requestHint();
    return settle().then(() => {
      session.reveal(1);
      expect(session.outcome).toMatchObject({
        hinted: true,
        tally: { won: 1, lost: 0 },
      });
      expect(getTally('3x3x2+hint+area', storage)).toEqual({ won: 1, lost: 0 });

      // Resetting forgets the records of the rule in force alone.
      session.resetBestTime();
      session.resetTally();
      expect(getTally('3x3x2+hint+area', storage)).toEqual({ won: 0, lost: 0 });
      expect(getTally('3x3x2+area', storage)).toEqual({ won: 1, lost: 1 });
      expect(getTally('3x3x2', storage)).toEqual({ won: 1, lost: 0 });
      expect(getBestTime('3x3x2', storage)).toBe(5000);
    });
  });
});

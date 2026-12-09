import { describe, expect, it } from 'vitest';
import { CLOSED } from '../core/types';
import { BOARD_STORAGE_KEY } from './board';
import { memoryStorage } from './testing/storage';
import { onBoards } from './testing/session';

describe('GameSession board', () => {
  it('starts on the easy board when nothing is remembered', () => {
    const { session, storage } = onBoards();
    expect(session.mode).toBe('easy');
    expect(session.config).toEqual({ rows: 9, cols: 9, mines: 10 });
    // Nothing is written until the player chooses.
    expect(storage.getItem(BOARD_STORAGE_KEY)).toBeNull();
  });

  it('starts a preset and remembers it', () => {
    const { session, storage, stored } = onBoards();
    session.playPreset('normal');
    expect(session.mode).toBe('normal');
    expect(session.config).toEqual({ rows: 16, cols: 16, mines: 40 });
    expect(session.status).toBe('ready');
    expect(stored()).toEqual({ mode: 'normal' });

    const next = onBoards({ storage }).session;
    expect(next.mode).toBe('normal');
    expect(next.config).toEqual({ rows: 16, cols: 16, mines: 40 });
    expect(next.status).toBe('ready');
  });

  it('lays the difficult board along the longer side of the screen, also when it is remembered', () => {
    const { session, storage, screen } = onBoards();
    session.playPreset('difficult');
    expect(session.config).toEqual({ rows: 16, cols: 30, mines: 99 });
    screen.landscape = false;
    session.playPreset('difficult');
    expect(session.config).toEqual({ rows: 30, cols: 16, mines: 99 });

    const wide = onBoards({ storage, landscape: () => true }).session;
    expect(wide.mode).toBe('difficult');
    expect(wide.config).toEqual({ rows: 16, cols: 30, mines: 99 });
    const tall = onBoards({ storage, landscape: () => false }).session;
    expect(tall.config).toEqual({ rows: 30, cols: 16, mines: 99 });
  });

  it('makes the board in play custom without starting over, and remembers that', () => {
    const { session, storage, stored } = onBoards();
    session.reveal(40);
    const game = session.game;
    session.chooseCustom();
    expect(session.mode).toBe('custom');
    expect(session.game).toBe(game);
    expect(stored()).toEqual({ mode: 'custom', rows: 9, cols: 9, mines: 10 });

    // Custom still, though the size is that of the easy board.
    const next = onBoards({ storage }).session;
    expect(next.mode).toBe('custom');
    expect(next.config).toEqual({ rows: 9, cols: 9, mines: 10 });
  });

  it('starts a custom board within the limits and remembers it', () => {
    const { session, storage, stored } = onBoards();
    session.playCustom({ rows: 5, cols: 12, mines: 500 });
    expect(session.mode).toBe('custom');
    expect(session.config).toEqual({ rows: 5, cols: 12, mines: 59 });
    expect(stored()).toEqual({ mode: 'custom', rows: 5, cols: 12, mines: 59 });

    session.playCustom({ rows: 5, cols: 12, mines: 7 });
    const next = onBoards({ storage }).session;
    expect(next.mode).toBe('custom');
    expect(next.config).toEqual({ rows: 5, cols: 12, mines: 7 });
  });

  it('keeps the board and what is remembered when a game is played again', () => {
    const { session, stored } = onBoards();
    session.playPreset('normal');
    session.reveal(0);
    session.newGame();
    expect(session.mode).toBe('normal');
    expect(session.config).toEqual({ rows: 16, cols: 16, mines: 40 });
    expect(stored()).toEqual({ mode: 'normal' });
  });

  it('remembers the board and nothing of the game on it', () => {
    const { session, storage } = onBoards();
    session.playPreset('normal');
    session.reveal(0);
    session.toggleFlag(255);
    expect(session.status).toBe('playing');

    const next = onBoards({ storage }).session;
    expect(next.status).toBe('ready');
    expect([...next.view.cells].every((cell) => cell === CLOSED)).toBe(true);
    expect(next.elapsedMs).toBe(0);
  });

  it('takes the board it is given over the remembered one', () => {
    const storage = memoryStorage();
    storage.setItem(BOARD_STORAGE_KEY, '{"mode":"normal"}');
    const custom = onBoards({
      storage,
      config: { rows: 5, cols: 6, mines: 4 },
    }).session;
    expect(custom.mode).toBe('custom');
    expect(custom.config).toEqual({ rows: 5, cols: 6, mines: 4 });
    const preset = onBoards({
      storage,
      config: { rows: 30, cols: 16, mines: 99 },
    }).session;
    expect(preset.mode).toBe('difficult');
    expect(preset.config).toEqual({ rows: 30, cols: 16, mines: 99 });
  });
});

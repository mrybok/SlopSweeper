import { describe, expect, it } from 'vitest';
import { solve } from '../core/solver';
import { gameFromLayout } from '../core/testing/layout';
import { CLOSED, FLAGGED } from '../core/types';
import { GameSession } from './session.svelte';
import {
  manualClient,
  instantClient,
  settle,
  TWO_MINES,
  ONE_CLICK,
  UNCERTAIN,
  setup,
} from './testing/session';

describe('GameSession moves and solving', () => {
  it('starts ready, with nothing solved', () => {
    const { session, running } = setup(TWO_MINES);
    expect(session.status).toBe('ready');
    expect(session.solver).toBeNull();
    expect(session.solving).toBe(false);
    expect(session.outcome).toBeNull();
    expect(session.minesRemaining).toBe(2);
    expect(session.timeText).toBe('00:00');
    expect(session.view.cells.every((cell) => cell === CLOSED)).toBe(true);
    expect(running()).toBe(0);
  });

  it('asks for a solve after a reveal that changes the board', async () => {
    const { calls, client } = manualClient();
    const { session } = setup(TWO_MINES, client);
    session.reveal(7);
    expect(session.status).toBe('playing');
    expect(session.solving).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.view).toEqual(session.view);

    // Revealing an open tile changes nothing, so nothing is asked.
    session.reveal(7);
    expect(calls).toHaveLength(1);

    calls[0]!.resolve(solve(calls[0]!.view));
    await settle();
    expect(session.solving).toBe(false);
    expect(session.solver?.status).toBe('ok');
  });

  it('does not solve when a flag is toggled', () => {
    const { calls, client } = manualClient();
    const { session } = setup(TWO_MINES, client);
    session.toggleFlag(0);
    expect(session.minesRemaining).toBe(1);
    session.reveal(7);
    session.toggleFlag(1);
    session.toggleFlag(1);
    expect(calls).toHaveLength(1);
    expect(session.view.cells[0]).toBe(FLAGGED);
  });

  it('flags the mines the solver proves, at full help', async () => {
    const { session } = setup(TWO_MINES);
    session.reveal(7);
    await settle();
    expect(session.solver?.mines).toEqual([0, 2]);
    expect(session.view.cells[0]).toBe(FLAGGED);
    expect(session.view.cells[2]).toBe(FLAGGED);
    expect(session.view.cells[1]).toBe(CLOSED);
    expect(session.minesRemaining).toBe(0);
  });

  it('leaves the player’s own flags alone when auto-flagging', async () => {
    const { session } = setup(TWO_MINES);
    session.toggleFlag(0); // right
    session.toggleFlag(1); // wrong, and the solver knows it
    session.reveal(7);
    await settle();
    expect(session.view.cells[0]).toBe(FLAGGED);
    expect(session.view.cells[1]).toBe(FLAGGED);
    expect(session.view.cells[2]).toBe(FLAGGED);
    expect(session.minesRemaining).toBe(-1);
  });

  it('flags them where the tiles show the chance of a mine too', async () => {
    const { session } = setup(TWO_MINES, instantClient, { assist: 'chances' });
    session.reveal(7);
    await settle();
    expect(session.view.cells[0]).toBe(FLAGGED);
    expect(session.view.cells[2]).toBe(FLAGGED);
    expect(session.minesRemaining).toBe(0);
  });

  it('does not flag where the tiles show no figure', async () => {
    const { session } = setup(TWO_MINES);
    session.setAssist('hints');
    session.reveal(7);
    await settle();
    expect(session.solver?.mines).toEqual([0, 2]);
    expect(session.view.cells[0]).toBe(CLOSED);
    expect(session.minesRemaining).toBe(2);
  });

  it('ignores superseded and out-of-date answers', async () => {
    const { calls, client } = manualClient();
    const { session } = setup(UNCERTAIN, client);
    session.reveal(1);
    session.reveal(3);
    expect(calls).toHaveLength(2);

    // The real client answers the overtaken request with null.
    calls[0]!.resolve(null);
    await settle();
    expect(session.solver).toBeNull();
    expect(session.solving).toBe(true);

    calls[1]!.resolve(solve(calls[1]!.view));
    await settle();
    expect(session.solving).toBe(false);
    const current = session.solver;
    expect(current).not.toBeNull();

    // Even a real answer is dropped once a newer request has gone out.
    session.reveal(4);
    session.newGame();
    calls[2]!.resolve(solve(calls[2]!.view));
    await settle();
    expect(session.solver).toBeNull();
    expect(session.solving).toBe(false);
  });

  it('chords through the engine and solves afterwards', async () => {
    // Tile 4 shows 1 with the mine at 0 flagged: chording opens the rest.
    const { session } = setup(['*..', '...', '...']);
    session.toggleFlag(0);
    session.reveal(4);
    expect(session.status).toBe('playing');
    session.chord(4);
    expect(session.status).toBe('won');
  });

  it('newGame resets everything and abandons the solve in flight', async () => {
    const { calls, hints, log, client } = manualClient();
    const { session, advance, running } = setup(UNCERTAIN, client);
    session.reveal(1);
    advance(5000);
    session.requestHint();
    hints[0]!.resolve([2]);
    await settle();
    expect(session.elapsedMs).toBe(5000);
    expect(session.hint).toBe(2);
    expect(calls).toHaveLength(1);

    session.newGame();
    expect(log.cancelled).toBe(1);
    expect(session.status).toBe('ready');
    expect(session.solver).toBeNull();
    expect(session.solving).toBe(false);
    expect(session.elapsedMs).toBe(0);
    expect(session.hint).toBeNull();
    expect(session.outcome).toBeNull();
    expect(running()).toBe(0);
  });

  it('newGame can change the board', () => {
    const configs: unknown[] = [];
    const session = new GameSession({
      solverClient: instantClient,
      storage: null,
      createGame: (config) => {
        configs.push(config);
        return gameFromLayout(ONE_CLICK);
      },
    });
    session.newGame({ rows: 16, cols: 16, mines: 40 });
    expect(configs).toEqual([
      { rows: 9, cols: 9, mines: 10 },
      { rows: 16, cols: 16, mines: 40 },
    ]);
  });

  it('creates real random games by default', () => {
    const session = new GameSession({
      solverClient: instantClient,
      storage: null,
      config: { rows: 5, cols: 6, mines: 4 },
    });
    expect(session.config).toEqual({ rows: 5, cols: 6, mines: 4 });
    session.reveal(0);
    expect(session.status).not.toBe('lost');
    session.dispose();
  });
});

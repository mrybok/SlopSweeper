import { describe, expect, it } from 'vitest';
import { chanceHintTiles } from '../core/policy/hint';
import { safestTiles } from '../core/policy/safest';
import { solve } from '../core/solver';
import { gameFromLayout } from '../core/testing/layout';
import { CLOSED, FLAGGED } from '../core/types';
import { ASSIST_STORAGE_KEY } from './assist';
import { getBestTime, recordTime } from './bestTimes';
import { GameSession } from './session.svelte';
import type { SessionOptions } from './session.svelte';
import { memoryStorage } from './testing/storage';
import {
  manualClient,
  instantClient,
  settle,
  TWO_MINES,
  TIED,
  setup,
} from './testing/session';

describe('GameSession solver help', () => {
  it('starts with full help when nothing is remembered', () => {
    const { session } = setup(TWO_MINES);
    expect(session.assist).toBe('full');
    expect(session.assistUsed).toBe('full');
  });

  it('starts at the remembered level and remembers a new one', () => {
    const storage = memoryStorage();
    storage.setItem(ASSIST_STORAGE_KEY, 'hints');
    const session = new GameSession({
      solverClient: instantClient,
      storage,
      createGame: () => gameFromLayout(TWO_MINES),
    });
    expect(session.assist).toBe('hints');

    session.setAssist('off');
    expect(storage.getItem(ASSIST_STORAGE_KEY)).toBe('off');
    session.dispose();
  });

  it('takes the level it is given over the remembered one', () => {
    const storage = memoryStorage();
    storage.setItem(ASSIST_STORAGE_KEY, 'hints');
    const session = new GameSession({
      assist: 'off',
      solverClient: instantClient,
      storage,
      createGame: () => gameFromLayout(TWO_MINES),
    });
    expect(session.assist).toBe('off');
    session.dispose();
  });

  it('still solves with help off, but flags nothing and gives no hints', async () => {
    const { session } = setup(TWO_MINES);
    session.setAssist('off');
    session.reveal(7);
    await settle();
    expect(session.solver?.mines).toEqual([0, 2]);
    expect(session.view.cells[0]).toBe(CLOSED);
    session.requestHint();
    await settle();
    expect(session.hint).toBeNull();
  });

  it('drops a standing hint when help is switched off', async () => {
    const { session } = setup(TWO_MINES);
    session.setAssist('hints');
    session.reveal(7);
    await settle();
    session.requestHint();
    await settle();
    expect(session.hint).toBe(1);
    session.setAssist('off');
    expect(session.hint).toBeNull();
  });

  it('drops a hint on its way when help is switched off', async () => {
    const { hints, client } = manualClient();
    const { session } = setup(TWO_MINES, client);
    session.reveal(7);
    session.requestHint();
    session.setAssist('off');
    hints[0]!.resolve([1]);
    await settle();
    expect(session.hint).toBeNull();
  });

  it('drops a standing hint when the level changes: each has a rule of its own', async () => {
    const { session } = setup(TWO_MINES, instantClient, { assist: 'hints' });
    session.reveal(7);
    await settle();
    session.requestHint();
    await settle();
    expect(session.hint).toBe(1);
    // The same level again changes nothing.
    session.setAssist('hints');
    expect(session.hint).toBe(1);
    session.setAssist('chances');
    expect(session.hint).toBeNull();
    // The game still had a hint.
    expect(session.hinted).toBe(true);
    session.requestHint();
    await settle();
    expect(session.hint).toBe(1);
    session.setAssist('full');
    expect(session.hint).toBeNull();
  });

  it('asks for a hint by the rule of the level that is on', async () => {
    const { calls, hints, client } = manualClient();
    // The player's own weight is for the level that shows the risk.
    const { session } = setup(TIED, client, { assist: 'hints', safety: 40 });
    session.reveal(0);
    calls[0]!.resolve(solve(calls[0]!.view));
    await settle();

    // With nothing on the tiles: the best move known, at the weight that
    // wins the most games.
    session.requestHint();
    expect(hints[0]!.safety).toBe(87.5);

    // Where the tiles show the chance of a mine: by that chance alone.
    session.setAssist('chances');
    session.requestHint();
    expect(hints[1]!.safety).toBeNull();

    // Where they show the risk: by the player's weight.
    session.setAssist('full');
    session.requestHint();
    expect(hints[2]!.safety).toBe(40);
  });

  it('hints at a least likely mine where the tiles show the chance of a mine', async () => {
    // Above the endgame search's limit.
    const wide = ['.......', '.*..*..', '...*...', '.*....*', '..*....'];
    const { session } = setup(wide, instantClient, { assist: 'chances' });
    session.reveal(0);
    await settle();
    expect(session.solver?.safe).toEqual([]);
    session.requestHint();
    await settle();
    expect(safestTiles(session.view, session.solver)).toContain(session.hint);
    expect(chanceHintTiles(session.view, session.solver)).toContain(
      session.hint,
    );
  });

  it('weighs the figures at full help only, and not at full safety', () => {
    const cases: [SessionOptions, boolean][] = [
      [{}, true],
      [{ safety: 100 }, false],
      [{ assist: 'chances' }, false],
      [{ assist: 'chances', safety: 0 }, false],
      [{ assist: 'hints' }, false],
      [{ assist: 'off' }, false],
    ];
    for (const [options, weighs] of cases) {
      expect(setup(TIED, instantClient, options).session.weighs).toBe(weighs);
    }
  });

  it('flags the proven mines as soon as full help is switched on', async () => {
    const { session } = setup(TWO_MINES);
    session.setAssist('hints');
    session.reveal(7);
    await settle();
    expect(session.minesRemaining).toBe(2);

    session.setAssist('full');
    expect(session.view.cells[0]).toBe(FLAGGED);
    expect(session.view.cells[2]).toBe(FLAGGED);
    expect(session.minesRemaining).toBe(0);
  });

  it('keeps a best time for each level', () => {
    const { session, advance, storage } = setup(TWO_MINES);
    const win = (ms: number) => {
      session.newGame();
      session.reveal(7);
      advance(ms);
      session.reveal(1);
      return session.outcome;
    };

    session.setAssist('off');
    expect(win(20_000)).toMatchObject({
      assist: 'off',
      bestMs: 20_000,
      isNewBest: true,
    });

    // Slower, but the first at its own level.
    session.setAssist('full');
    expect(win(30_000)).toMatchObject({
      assist: 'full',
      hinted: false,
      bestMs: 30_000,
      isNewBest: true,
    });

    session.setAssist('off');
    expect(win(25_000)).toMatchObject({
      assist: 'off',
      bestMs: 20_000,
      isNewBest: false,
    });

    expect(getBestTime('3x3x2:off', storage)).toBe(20_000);
    expect(getBestTime('3x3x2', storage)).toBe(30_000);
    expect(getBestTime('3x3x2:hints', storage)).toBeNull();

    // The chances of a mine on the tiles are a level of their own.
    session.setAssist('chances');
    expect(win(10_000)).toMatchObject({
      assist: 'chances',
      bestMs: 10_000,
      isNewBest: true,
    });
    expect(getBestTime('3x3x2:chances', storage)).toBe(10_000);
    expect(getBestTime('3x3x2', storage)).toBe(30_000);
  });

  it('counts a game under the most help it has had', () => {
    const { session } = setup(TWO_MINES);
    session.setAssist('off');
    session.reveal(7);
    session.setAssist('hints');
    session.setAssist('off');
    expect(session.assist).toBe('off');
    expect(session.assistUsed).toBe('hints');
    session.reveal(1);
    expect(session.outcome).toMatchObject({
      status: 'won',
      assist: 'hints',
    });
  });

  it('lets the level be lowered freely before the first move', () => {
    const { session } = setup(TWO_MINES);
    session.setAssist('off');
    expect(session.assistUsed).toBe('off');
    session.reveal(7);
    session.reveal(1);
    expect(session.outcome?.assist).toBe('off');
  });

  it('starts each new game at the level that is on', () => {
    const { session } = setup(TWO_MINES);
    session.reveal(7);
    session.setAssist('off');
    expect(session.assistUsed).toBe('full');
    session.newGame();
    expect(session.assistUsed).toBe('off');
  });

  it('does not change a finished game by changing the level', () => {
    const { session } = setup(TWO_MINES);
    session.setAssist('off');
    session.reveal(7);
    session.reveal(1);
    session.setAssist('full');
    expect(session.outcome?.assist).toBe('off');
    expect(session.assistUsed).toBe('off');
  });

  it("resets the best time of the finished game's level only", () => {
    const { session, storage } = setup(TWO_MINES);
    recordTime('3x3x2', 50_000, storage);
    session.setAssist('off');
    session.reveal(7);
    session.reveal(1);
    session.setAssist('full');

    session.resetBestTime();
    expect(session.outcome).toMatchObject({ bestMs: null, isNewBest: false });
    expect(getBestTime('3x3x2:off', storage)).toBeNull();
    expect(getBestTime('3x3x2', storage)).toBe(50_000);
  });

  it('reports a loss with the best time of its own level', () => {
    const { session, storage } = setup(TWO_MINES);
    recordTime('3x3x2', 9000, storage);
    recordTime('3x3x2:hints', 15_000, storage);
    session.setAssist('hints');
    session.reveal(7);
    session.reveal(0);
    expect(session.outcome).toMatchObject({
      status: 'lost',
      assist: 'hints',
      bestMs: 15_000,
    });
  });
});

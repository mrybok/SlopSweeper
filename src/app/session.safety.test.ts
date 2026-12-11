import { describe, expect, it } from 'vitest';
import { hintTiles } from '../core/policy/hint';
import { progressChances } from '../core/policy/progress';
import { solve } from '../core/solver';
import { CLOSED, FLAGGED } from '../core/types';
import { SAFETY_STORAGE_KEY } from './safety';
import { memoryStorage } from './testing/storage';
import {
  manualClient,
  instantClient,
  settle,
  TWO_MINES,
  ONE_CLICK,
  TIED,
  setup,
} from './testing/session';

describe('GameSession safety against progress', () => {
  it('starts at 87.5 when nothing is remembered', () => {
    expect(setup(TIED).session.safety).toBe(87.5);
  });

  it('starts at the remembered weight and remembers a new one', () => {
    const storage = memoryStorage();
    storage.setItem(SAFETY_STORAGE_KEY, '75');
    const { session } = setup(TIED, instantClient, { storage });
    expect(session.safety).toBe(75);

    session.setSafety(60);
    expect(session.safety).toBe(60);
    expect(storage.getItem(SAFETY_STORAGE_KEY)).toBe('60');
  });

  it('takes the weight it is given over the remembered one, to the nearest step', () => {
    const storage = memoryStorage();
    storage.setItem(SAFETY_STORAGE_KEY, '75');
    const { session } = setup(TIED, instantClient, { storage, safety: 71 });
    expect(session.safety).toBe(70);
    session.setSafety(140);
    expect(session.safety).toBe(100);
    session.setSafety(-3);
    expect(session.safety).toBe(0);
  });

  it('asks for the progress chances with each solve, and holds them beside the answer', async () => {
    const { calls, client } = manualClient();
    const { session } = setup(TIED, client);
    session.reveal(0);
    expect(calls[0]!.progress).toBe(true);
    expect(session.progress).toBeNull();

    const result = solve(calls[0]!.view);
    const chances = progressChances(calls[0]!.view, result)!;
    calls[0]!.resolve(result, chances);
    await settle();
    expect(session.solver).toBe(result);
    expect(session.progress).toBe(chances);
    // Tiles 2 and 6 always prove another tile safe; the corners never do.
    expect(session.progress![2]).toBeCloseTo(0.75, 12);
    expect(session.progress![3]).toBe(0);
  });

  it('has none when a tile is proven safe', async () => {
    const { session } = setup(TWO_MINES);
    session.reveal(7);
    await settle();
    expect(session.solver?.safe).toEqual([1]);
    expect(session.progress).toBeNull();
  });

  it('does not ask for them at full safety, nor with help off, nor where the tiles show the chance of a mine', () => {
    const full = manualClient();
    setup(TIED, full.client, { safety: 100 }).session.reveal(0);
    expect(full.calls[0]!.progress).toBe(false);

    const chances = manualClient();
    setup(TIED, chances.client, { assist: 'chances' }).session.reveal(0);
    expect(chances.calls[0]!.progress).toBe(false);

    const off = manualClient();
    setup(TIED, off.client, { assist: 'off' }).session.reveal(0);
    expect(off.calls[0]!.progress).toBe(false);
  });

  it('forgets them with a new game', async () => {
    const { session } = setup(TIED);
    session.reveal(0);
    await settle();
    expect(session.progress).not.toBeNull();
    session.newGame();
    expect(session.progress).toBeNull();
  });

  it('solves the position again when safety comes off 100', async () => {
    const { calls, client } = manualClient();
    const { session } = setup(TIED, client, { safety: 100 });
    // Before the first move there is nothing to solve.
    session.setSafety(95);
    session.setSafety(100);
    expect(calls).toHaveLength(0);

    session.reveal(0);
    const result = solve(calls[0]!.view);
    calls[0]!.resolve(result);
    await settle();
    expect(session.solving).toBe(false);

    session.setSafety(90);
    expect(calls).toHaveLength(2);
    expect(calls[1]).toMatchObject({ view: calls[0]!.view, progress: true });
    expect(session.solving).toBe(true);
    // Until the answer, the tiles keep what they had.
    expect(session.solver).toBe(result);
    expect(session.progress).toBeNull();

    const chances = progressChances(calls[1]!.view, result)!;
    calls[1]!.resolve(solve(calls[1]!.view), chances);
    await settle();
    expect(session.solving).toBe(false);
    expect(session.progress).toBe(chances);

    // They are there now, whatever the weight.
    session.setSafety(50);
    session.setSafety(100);
    session.setSafety(80);
    expect(calls).toHaveLength(2);
    expect(session.progress).toBe(chances);
  });

  it('solves the position again when full help is switched on', async () => {
    const { calls, client } = manualClient();
    const { session } = setup(TIED, client, { assist: 'off' });
    session.reveal(0);
    calls[0]!.resolve(solve(calls[0]!.view));
    await settle();

    // With hints only the tiles show no figure, and with the chances of a
    // mine a figure that needs nothing more: nothing to work out.
    session.setAssist('hints');
    session.setAssist('chances');
    expect(calls).toHaveLength(1);
    session.setAssist('full');
    expect(calls).toHaveLength(2);
    expect(calls[1]!.progress).toBe(true);
    session.setAssist('hints');
    session.setAssist('full');
    expect(calls).toHaveLength(2);
  });

  it('does not solve a finished game again', async () => {
    const { calls, client } = manualClient();
    const { session } = setup(ONE_CLICK, client, { safety: 100 });
    session.reveal(8);
    expect(session.status).toBe('won');
    session.setSafety(90);
    expect(calls).toHaveLength(0);
  });

  it('leaves off a flag the player removed when it solves again', async () => {
    const { session } = setup(TWO_MINES, instantClient, { safety: 100 });
    session.reveal(7);
    await settle();
    expect(session.view.cells[0]).toBe(FLAGGED);
    session.toggleFlag(0);

    session.setSafety(90);
    await settle();
    expect(session.view.cells[0]).toBe(CLOSED);
    expect(session.view.cells[2]).toBe(FLAGGED);
  });

  it('flags with the second answer when it overtook the first', async () => {
    const { calls, client } = manualClient();
    const { session } = setup(TWO_MINES, client, { safety: 100 });
    session.reveal(7);
    session.setSafety(90);
    expect(calls).toHaveLength(2);

    // The first answer is out of date and changes nothing.
    calls[0]!.resolve(solve(calls[0]!.view));
    await settle();
    expect(session.solver).toBeNull();
    expect(session.view.cells[0]).toBe(CLOSED);

    calls[1]!.resolve(solve(calls[1]!.view));
    await settle();
    expect(session.view.cells[0]).toBe(FLAGGED);
    expect(session.view.cells[2]).toBe(FLAGGED);
  });

  it('asks for hints by the weight that is set', async () => {
    const { calls, hints, client } = manualClient();
    const { session } = setup(TIED, client);
    session.reveal(0);
    calls[0]!.resolve(solve(calls[0]!.view));
    await settle();
    session.requestHint();
    expect(hints[0]!.safety).toBe(87.5);
    hints[0]!.resolve([2, 6]);
    await settle();
    expect(session.hint).toBe(2);

    // The hint showing was chosen by the old weight, and so were its tiles.
    session.setSafety(40);
    expect(session.hint).toBeNull();
    session.requestHint();
    expect(hints).toHaveLength(2);
    expect(hints[1]!.safety).toBe(40);
  });

  it('keeps a hint when the weight changes at a level that does not go by it', async () => {
    for (const assist of ['hints', 'chances'] as const) {
      const { session } = setup(TIED, instantClient, { assist });
      session.reveal(0);
      await settle();
      session.requestHint();
      await settle();
      const { hint } = session;
      expect(hint).not.toBeNull();
      session.setSafety(40);
      expect(session.safety).toBe(40);
      expect(session.hint).toBe(hint);
    }
  });

  it('drops a hint on its way when the weight changes', async () => {
    const { hints, client } = manualClient();
    const { session } = setup(TIED, client);
    session.reveal(0);
    session.requestHint();
    session.setSafety(40);
    hints[0]!.resolve([2, 6]);
    await settle();
    expect(session.hint).toBeNull();
  });

  it('does nothing when the weight stays what it was', async () => {
    const { calls, client } = manualClient();
    const { session, storage } = setup(TIED, client);
    session.reveal(0);
    calls[0]!.resolve(solve(calls[0]!.view));
    await settle();
    session.requestHint();
    session.setSafety(87.5);
    // To the nearest step: still 87.5.
    session.setSafety(88);
    expect(storage.getItem(SAFETY_STORAGE_KEY)).toBeNull();
    expect(calls).toHaveLength(1);
  });

  it('gives the hint of the weight: the tile that tells more, or the safer one', async () => {
    // Above the endgame search's limit, so that the weights decide.
    const wide = ['.......', '.*..*..', '...*...', '.*....*', '..*....'];
    const hintAt = async (safety: number): Promise<number | null> => {
      const { session } = setup(wide, instantClient, { safety });
      session.reveal(0);
      await settle();
      expect(session.solver?.safe).toEqual([]);
      session.requestHint();
      await settle();
      const tiles = hintTiles(session.view, session.solver, safety);
      expect(tiles).toContain(session.hint);
      return session.hint;
    };
    expect(await hintAt(100)).not.toBeNull();
    expect(await hintAt(0)).not.toBeNull();
  });
});

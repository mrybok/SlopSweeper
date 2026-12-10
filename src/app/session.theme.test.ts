import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameSession } from './session.svelte';
import { THEME_STORAGE_KEY } from './theme';
import { memoryStorage } from './testing/storage';
import { instantClient, TIED, setup } from './testing/session';

describe('GameSession theme', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('follows the device when nothing is remembered', () => {
    expect(setup(TIED).session.theme).toBe('system');
  });

  it('starts at the remembered theme and remembers a new one', () => {
    const storage = memoryStorage();
    storage.setItem(THEME_STORAGE_KEY, 'dark');
    const { session } = setup(TIED, instantClient, { storage });
    expect(session.theme).toBe('dark');

    session.setTheme('light');
    expect(session.theme).toBe('light');
    expect(storage.getItem(THEME_STORAGE_KEY)).toBe('light');
  });

  it('reads the storage of the browser when it is given none', () => {
    vi.stubGlobal(
      'localStorage',
      memoryStorage({ [THEME_STORAGE_KEY]: 'dark' }),
    );
    const session = new GameSession({ solverClient: instantClient });
    expect(session.theme).toBe('dark');
    session.dispose();
  });

  it('leaves the game alone', () => {
    const { session } = setup(TIED);
    session.reveal(0);
    const { game, elapsedMs } = session;
    session.setTheme('dark');
    expect(session.game).toBe(game);
    expect(session.elapsedMs).toBe(elapsedMs);
    expect(session.outcome).toBeNull();
  });
});

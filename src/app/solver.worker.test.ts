import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseView } from '../core/solver/testing/ascii';
import type { WorkerRequest } from './solverClient';
import { answer } from './solverWork';

describe('the solver worker', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('answers each message it is sent', async () => {
    const listen =
      vi.fn<(type: string, listener: (event: unknown) => void) => void>();
    const post = vi.fn();
    vi.stubGlobal('addEventListener', listen);
    vi.stubGlobal('postMessage', post);

    await import('./solver.worker');
    expect(listen).toHaveBeenCalledTimes(1);
    const [type, listener] = listen.mock.calls[0]!;
    expect(type).toBe('message');

    const request: WorkerRequest = {
      id: 7,
      kind: 'solve',
      view: parseView(['.1.'], 1),
      progress: false,
    };
    listener({ data: request });
    expect(post).toHaveBeenCalledExactlyOnceWith(answer(request));
  });
});

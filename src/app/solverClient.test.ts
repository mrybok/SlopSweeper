import { afterEach, describe, expect, it, vi } from 'vitest';
import { hintTiles } from '../core/policy/hint';
import { progressChances } from '../core/policy/progress';
import { solve } from '../core/solver';
import { parseView } from '../core/solver/testing/ascii';
import type { BoardView } from '../core/types';
import { createSolverClient } from './solverClient';
import type { WorkerHandlers, WorkerLike, WorkerRequest } from './solverClient';
import { answer } from './solverWork';

class FakeWorker implements WorkerLike {
  terminated = false;
  readonly requests: WorkerRequest[] = [];

  constructor(readonly handlers: WorkerHandlers) {}

  postMessage(message: WorkerRequest): void {
    this.requests.push(message);
  }

  terminate(): void {
    this.terminated = true;
  }

  /** Answers the latest request the way the real worker would. */
  reply(request = this.requests.at(-1)!): void {
    this.handlers.onResponse(answer(request));
  }
}

function setup() {
  const workers: FakeWorker[] = [];
  const client = createSolverClient((handlers) => {
    const worker = new FakeWorker(handlers);
    workers.push(worker);
    return worker;
  });
  return { client, workers };
}

/** What a solve without the progress chances answers. */
const plain = (view: BoardView) => ({ result: solve(view), progress: null });

const viewA = parseView(['.1.'], 1);
const viewB = parseView(['.1..'], 2);
// The hint tiles are 2 and 6; the border rule would say 3 and 7.
const viewC = parseView(['1...', '....'], 2);

describe('the worker the client starts by itself', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is a module worker, and its messages are the answers', async () => {
    const started: StubWorker[] = [];
    class StubWorker {
      readonly listeners = new Map<string, (event: unknown) => void>();
      readonly posted: WorkerRequest[] = [];
      terminated = false;

      constructor(
        readonly url: URL,
        readonly options: WorkerOptions,
      ) {
        started.push(this);
      }

      addEventListener(type: string, listener: (event: unknown) => void) {
        this.listeners.set(type, listener);
      }

      postMessage(message: WorkerRequest): void {
        this.posted.push(message);
      }

      terminate(): void {
        this.terminated = true;
      }
    }
    vi.stubGlobal('Worker', StubWorker);

    const client = createSolverClient();
    const promise = client.solve(viewA, false);
    const worker = started[0]!;
    expect(worker.url.pathname).toMatch(/\/solver\.worker\.ts$/);
    expect(worker.options).toEqual({ type: 'module' });
    worker.listeners.get('message')!({ data: answer(worker.posted[0]!) });
    expect(await promise).toEqual(plain(viewA));

    // An error of the worker's ends the request in hand, as for any worker.
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const failing = client.solve(viewB, false);
    worker.listeners.get('error')!(new Error('boom'));
    expect(await failing).toBeNull();
    logged.mockRestore();
    client.dispose();
  });
});

describe('solver client', () => {
  it('starts no worker until asked', () => {
    const { workers } = setup();
    expect(workers).toHaveLength(0);
  });

  it('resolves with the worker’s result', async () => {
    const { client, workers } = setup();
    const promise = client.solve(viewA, false);
    expect(workers).toHaveLength(1);
    expect(workers[0]!.requests[0]!.view).toBe(viewA);
    workers[0]!.reply();
    expect(await promise).toEqual(plain(viewA));
  });

  it('reuses an idle worker', async () => {
    const { client, workers } = setup();
    const first = client.solve(viewA, false);
    workers[0]!.reply();
    await first;
    const second = client.solve(viewB, false);
    expect(workers).toHaveLength(1);
    workers[0]!.reply();
    expect(await second).toEqual(plain(viewB));
    expect(workers[0]!.terminated).toBe(false);
  });

  it('lets a newer request supersede one still running', async () => {
    const { client, workers } = setup();
    const first = client.solve(viewA, false);
    const second = client.solve(viewB, false);
    expect(await first).toBeNull();
    expect(workers).toHaveLength(2);
    expect(workers[0]!.terminated).toBe(true);

    // A late answer from the dead worker changes nothing.
    workers[0]!.reply();
    workers[1]!.reply();
    expect(await second).toEqual(plain(viewB));
  });

  it('ignores answers to requests it is not waiting for', async () => {
    const { client, workers } = setup();
    const promise = client.solve(viewA, false);
    const [request] = workers[0]!.requests;
    workers[0]!.handlers.onResponse({
      id: request!.id + 100,
      kind: 'solve',
      result: solve(viewB),
      progress: null,
    });
    // The right number on an answer of the wrong kind.
    workers[0]!.handlers.onResponse({
      id: request!.id,
      kind: 'hint',
      tiles: [],
    });
    workers[0]!.reply();
    expect(await promise).toEqual(plain(viewA));
  });

  it('cancel resolves the request in flight with null', async () => {
    const { client, workers } = setup();
    const promise = client.solve(viewA, false);
    client.cancel();
    expect(await promise).toBeNull();
    expect(workers[0]!.terminated).toBe(true);

    // Nothing in flight: a no-op that keeps the idle worker.
    const next = client.solve(viewB, false);
    workers[1]!.reply();
    await next;
    client.cancel();
    expect(workers[1]!.terminated).toBe(false);
  });

  it('resolves null and replaces the worker when it fails', async () => {
    const { client, workers } = setup();
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const promise = client.solve(viewA, false);
    workers[0]!.handlers.onError(new Error('boom'));
    expect(await promise).toBeNull();
    expect(workers[0]!.terminated).toBe(true);
    expect(logged).toHaveBeenCalledOnce();
    logged.mockRestore();

    const retry = client.solve(viewA, false);
    expect(workers).toHaveLength(2);
    workers[1]!.reply();
    expect(await retry).toEqual(plain(viewA));
  });

  it('brings the progress chances with the result when asked to', async () => {
    const { client, workers } = setup();
    const promise = client.solve(viewC, true);
    expect(workers[0]!.requests[0]).toMatchObject({
      kind: 'solve',
      view: viewC,
      progress: true,
    });
    workers[0]!.reply();
    const solved = await promise;
    expect(solved!.result).toEqual(solve(viewC));
    expect(solved!.progress).toEqual(progressChances(viewC, solve(viewC)));
    expect(solved!.progress![2]).toBeCloseTo(0.75, 12);

    // Not asked for: not worked out.
    const plainly = client.solve(viewC, false);
    expect(workers[0]!.requests[1]).toMatchObject({ progress: false });
    workers[0]!.reply();
    expect((await plainly)!.progress).toBeNull();
  });

  it('asks for the hint tiles of the weight it is given', async () => {
    const { client, workers } = setup();
    // 9 layouts; the least likely mine is tile 6, and tile 2 tells more.
    const view = parseView(['.2.', '...', '..2'], 3);
    for (const safety of [100, 0]) {
      const promise = client.hint(view, safety);
      expect(workers[0]!.requests.at(-1)).toMatchObject({
        kind: 'hint',
        safety,
      });
      workers[0]!.reply();
      expect(await promise).toEqual(hintTiles(view, solve(view), safety));
    }
  });

  it('names the hint tiles through the same worker', async () => {
    const { client, workers } = setup();
    const promise = client.hint(viewC, 90);
    expect(workers).toHaveLength(1);
    expect(workers[0]!.requests[0]).toMatchObject({
      kind: 'hint',
      view: viewC,
    });
    workers[0]!.reply();
    expect(await promise).toEqual([2, 6]);
    expect(workers[0]!.terminated).toBe(false);
  });

  it('lets a hint wait behind a solve without disturbing it', async () => {
    const { client, workers } = setup();
    const solved = client.solve(viewC, false);
    const hinted = client.hint(viewC, 90);
    expect(workers).toHaveLength(1);
    expect(workers[0]!.terminated).toBe(false);
    const [solveRequest, hintRequest] = workers[0]!.requests;
    workers[0]!.reply(solveRequest);
    workers[0]!.reply(hintRequest);
    expect(await solved).toEqual(plain(viewC));
    expect(await hinted).toEqual([2, 6]);
  });

  it('lets a newer hint request overtake an older one', async () => {
    const { client, workers } = setup();
    const first = client.hint(viewA, 90);
    const second = client.hint(viewC, 90);
    expect(await first).toBeNull();
    // The worker is kept: it may be in the middle of a solve.
    expect(workers).toHaveLength(1);
    expect(workers[0]!.terminated).toBe(false);
    const [firstRequest, secondRequest] = workers[0]!.requests;
    workers[0]!.reply(firstRequest);
    workers[0]!.reply(secondRequest);
    expect(await second).toEqual([2, 6]);
  });

  it('abandons a hint when a solve is asked for, or on cancel', async () => {
    const { client, workers } = setup();
    const hinted = client.hint(viewA, 90);
    const solved = client.solve(viewB, false);
    expect(await hinted).toBeNull();
    expect(workers[0]!.terminated).toBe(true);
    workers[1]!.reply();
    expect(await solved).toEqual(plain(viewB));

    const again = client.hint(viewC, 90);
    client.cancel();
    expect(await again).toBeNull();
    expect(workers[1]!.terminated).toBe(true);
  });

  it('answers a hint with null when the worker fails or after dispose', async () => {
    const { client, workers } = setup();
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const promise = client.hint(viewC, 90);
    workers[0]!.handlers.onError(new Error('boom'));
    expect(await promise).toBeNull();
    logged.mockRestore();

    client.dispose();
    expect(await client.hint(viewC, 90)).toBeNull();
    expect(workers).toHaveLength(1);
  });

  it('ignores an answer to a solve that is no longer wanted', async () => {
    const { client, workers } = setup();
    const promise = client.solve(viewA, false);
    const request = workers[0]!.requests[0]!;
    client.cancel();
    expect(await promise).toBeNull();
    expect(() => workers[0]!.reply(request)).not.toThrow();
  });

  it('dispose terminates the worker and refuses further work', async () => {
    const { client, workers } = setup();
    const promise = client.solve(viewA, false);
    client.dispose();
    expect(await promise).toBeNull();
    expect(workers[0]!.terminated).toBe(true);
    expect(await client.solve(viewB, false)).toBeNull();
    expect(workers).toHaveLength(1);

    const idle = setup();
    const done = idle.client.solve(viewA, false);
    idle.workers[0]!.reply();
    await done;
    idle.client.dispose();
    expect(idle.workers[0]!.terminated).toBe(true);
  });
});

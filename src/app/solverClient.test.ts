import { describe, expect, it, vi } from 'vitest';
import { hintTiles } from '../core/policy/lookahead';
import { solve } from '../core/solver';
import { parseView } from '../core/solver/testing/ascii';
import { createSolverClient } from './solverClient';
import type { WorkerHandlers, WorkerLike, WorkerRequest } from './solverClient';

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
    const { id, kind, view } = request;
    const result = solve(view);
    this.handlers.onResponse(
      kind === 'hint'
        ? { id, kind, tiles: hintTiles(view, result) }
        : { id, kind, result },
    );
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

const viewA = parseView(['.1.'], 1);
const viewB = parseView(['.1..'], 2);
// The hint tiles are 2 and 6; the border rule would say 3 and 7.
const viewC = parseView(['1...', '....'], 2);

describe('solver client', () => {
  it('starts no worker until asked', () => {
    const { workers } = setup();
    expect(workers).toHaveLength(0);
  });

  it('resolves with the worker’s result', async () => {
    const { client, workers } = setup();
    const promise = client.solve(viewA);
    expect(workers).toHaveLength(1);
    expect(workers[0]!.requests[0]!.view).toBe(viewA);
    workers[0]!.reply();
    expect(await promise).toEqual(solve(viewA));
  });

  it('reuses an idle worker', async () => {
    const { client, workers } = setup();
    const first = client.solve(viewA);
    workers[0]!.reply();
    await first;
    const second = client.solve(viewB);
    expect(workers).toHaveLength(1);
    workers[0]!.reply();
    expect(await second).toEqual(solve(viewB));
    expect(workers[0]!.terminated).toBe(false);
  });

  it('lets a newer request supersede one still running', async () => {
    const { client, workers } = setup();
    const first = client.solve(viewA);
    const second = client.solve(viewB);
    expect(await first).toBeNull();
    expect(workers).toHaveLength(2);
    expect(workers[0]!.terminated).toBe(true);

    // A late answer from the dead worker changes nothing.
    workers[0]!.reply();
    workers[1]!.reply();
    expect(await second).toEqual(solve(viewB));
  });

  it('ignores answers to requests it is not waiting for', async () => {
    const { client, workers } = setup();
    const promise = client.solve(viewA);
    const [request] = workers[0]!.requests;
    workers[0]!.handlers.onResponse({
      id: request!.id + 100,
      kind: 'solve',
      result: solve(viewB),
    });
    // The right number on an answer of the wrong kind.
    workers[0]!.handlers.onResponse({
      id: request!.id,
      kind: 'hint',
      tiles: [],
    });
    workers[0]!.reply();
    expect(await promise).toEqual(solve(viewA));
  });

  it('cancel resolves the request in flight with null', async () => {
    const { client, workers } = setup();
    const promise = client.solve(viewA);
    client.cancel();
    expect(await promise).toBeNull();
    expect(workers[0]!.terminated).toBe(true);

    // Nothing in flight: a no-op that keeps the idle worker.
    const next = client.solve(viewB);
    workers[1]!.reply();
    await next;
    client.cancel();
    expect(workers[1]!.terminated).toBe(false);
  });

  it('resolves null and replaces the worker when it fails', async () => {
    const { client, workers } = setup();
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const promise = client.solve(viewA);
    workers[0]!.handlers.onError(new Error('boom'));
    expect(await promise).toBeNull();
    expect(workers[0]!.terminated).toBe(true);
    expect(logged).toHaveBeenCalledOnce();
    logged.mockRestore();

    const retry = client.solve(viewA);
    expect(workers).toHaveLength(2);
    workers[1]!.reply();
    expect(await retry).toEqual(solve(viewA));
  });

  it('names the hint tiles through the same worker', async () => {
    const { client, workers } = setup();
    const promise = client.hint(viewC);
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
    const solved = client.solve(viewC);
    const hinted = client.hint(viewC);
    expect(workers).toHaveLength(1);
    expect(workers[0]!.terminated).toBe(false);
    const [solveRequest, hintRequest] = workers[0]!.requests;
    workers[0]!.reply(solveRequest);
    workers[0]!.reply(hintRequest);
    expect(await solved).toEqual(solve(viewC));
    expect(await hinted).toEqual([2, 6]);
  });

  it('lets a newer hint request overtake an older one', async () => {
    const { client, workers } = setup();
    const first = client.hint(viewA);
    const second = client.hint(viewC);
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
    const hinted = client.hint(viewA);
    const solved = client.solve(viewB);
    expect(await hinted).toBeNull();
    expect(workers[0]!.terminated).toBe(true);
    workers[1]!.reply();
    expect(await solved).toEqual(solve(viewB));

    const again = client.hint(viewC);
    client.cancel();
    expect(await again).toBeNull();
    expect(workers[1]!.terminated).toBe(true);
  });

  it('answers a hint with null when the worker fails or after dispose', async () => {
    const { client, workers } = setup();
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const promise = client.hint(viewC);
    workers[0]!.handlers.onError(new Error('boom'));
    expect(await promise).toBeNull();
    logged.mockRestore();

    client.dispose();
    expect(await client.hint(viewC)).toBeNull();
    expect(workers).toHaveLength(1);
  });

  it('dispose terminates the worker and refuses further work', async () => {
    const { client, workers } = setup();
    const promise = client.solve(viewA);
    client.dispose();
    expect(await promise).toBeNull();
    expect(workers[0]!.terminated).toBe(true);
    expect(await client.solve(viewB)).toBeNull();
    expect(workers).toHaveLength(1);

    const idle = setup();
    const done = idle.client.solve(viewA);
    idle.workers[0]!.reply();
    await done;
    idle.client.dispose();
    expect(idle.workers[0]!.terminated).toBe(true);
  });
});

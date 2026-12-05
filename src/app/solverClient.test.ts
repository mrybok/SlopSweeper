import { describe, expect, it, vi } from 'vitest';
import { solve } from '../core/solver';
import { parseView } from '../core/solver/testing/ascii';
import { createSolverClient } from './solverClient';
import type { SolveRequest, WorkerHandlers, WorkerLike } from './solverClient';

class FakeWorker implements WorkerLike {
  terminated = false;
  readonly requests: SolveRequest[] = [];

  constructor(readonly handlers: WorkerHandlers) {}

  postMessage(message: SolveRequest): void {
    this.requests.push(message);
  }

  terminate(): void {
    this.terminated = true;
  }

  /** Answers the latest request the way the real worker would. */
  reply(request = this.requests.at(-1)!): void {
    this.handlers.onResponse({ id: request.id, result: solve(request.view) });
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
      result: solve(viewB),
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

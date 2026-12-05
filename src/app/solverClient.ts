import type { SolverResult } from '../core/solver';
import type { BoardView } from '../core/types';

export interface SolveRequest {
  readonly id: number;
  readonly view: BoardView;
}

export interface SolveResponse {
  readonly id: number;
  readonly result: SolverResult;
}

/** The part of `Worker` the client uses, so tests can supply a fake. */
export interface WorkerLike {
  postMessage(message: SolveRequest): void;
  terminate(): void;
}

/** What a worker reports back through. */
export interface WorkerHandlers {
  onResponse(response: SolveResponse): void;
  onError(error: unknown): void;
}

export type WorkerFactory = (handlers: WorkerHandlers) => WorkerLike;

export interface SolverClient {
  /**
   * Solves off the main thread. Only the latest request counts: a request
   * that is overtaken by a newer one, cancelled, or whose worker fails
   * resolves to `null`.
   */
  solve(view: BoardView): Promise<SolverResult | null>;
  /** Abandons the request in flight, if any. */
  cancel(): void;
  /** Cancels and refuses further requests. */
  dispose(): void;
}

const createWorker: WorkerFactory = ({ onResponse, onError }) => {
  // Written out in full so that Vite sees it and bundles the worker.
  const worker = new Worker(new URL('./solver.worker.ts', import.meta.url), {
    type: 'module',
  });
  worker.addEventListener('message', (event: MessageEvent<SolveResponse>) => {
    onResponse(event.data);
  });
  worker.addEventListener('error', onError);
  return worker;
};

export function createSolverClient(
  workerFactory: WorkerFactory = createWorker,
): SolverClient {
  let worker: WorkerLike | null = null;
  let pending: {
    id: number;
    resolve: (result: SolverResult | null) => void;
  } | null = null;
  let lastId = 0;
  let disposed = false;

  const stopWorker = (): void => {
    worker?.terminate();
    worker = null;
  };

  // A solve is CPU-bound and cannot be interrupted, so abandoning one means
  // killing its worker. An idle worker is kept for the next request.
  const cancel = (): void => {
    if (pending === null) return;
    const { resolve } = pending;
    pending = null;
    stopWorker();
    resolve(null);
  };

  const startWorker = (): WorkerLike =>
    workerFactory({
      onResponse({ id, result }) {
        if (pending === null || id !== pending.id) return;
        const { resolve } = pending;
        pending = null;
        resolve(result);
      },
      onError(error) {
        console.error('Solver worker failed', error);
        cancel();
        stopWorker();
      },
    });

  return {
    solve(view) {
      if (disposed) return Promise.resolve(null);
      cancel();
      worker ??= startWorker();
      const id = ++lastId;
      const target = worker;
      return new Promise((resolve) => {
        pending = { id, resolve };
        // A worker, not a window: there is no target origin to give.
        // oxlint-disable-next-line unicorn/require-post-message-target-origin
        target.postMessage({ id, view });
      });
    },
    cancel,
    dispose() {
      cancel();
      stopWorker();
      disposed = true;
    },
  };
}

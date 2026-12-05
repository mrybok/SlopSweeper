import type { SolverResult } from '../core/solver';
import type { BoardView, TileIndex } from '../core/types';

/** `solve` asks for the probabilities of a view, `hint` for its hint tiles. */
export interface WorkerRequest {
  readonly id: number;
  readonly kind: 'solve' | 'hint';
  readonly view: BoardView;
}

export type WorkerResponse =
  | {
      readonly id: number;
      readonly kind: 'solve';
      readonly result: SolverResult;
    }
  | { readonly id: number; readonly kind: 'hint'; readonly tiles: TileIndex[] };

/** The part of `Worker` the client uses, so tests can supply a fake. */
export interface WorkerLike {
  postMessage(message: WorkerRequest): void;
  terminate(): void;
}

/** What a worker reports back through. */
export interface WorkerHandlers {
  onResponse(response: WorkerResponse): void;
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
  /**
   * The tiles a hint may point at in `view` (`hintTiles`), worked out off the
   * main thread. It waits its turn behind a solve in flight and leaves that
   * solve alone. Resolves to `null` when overtaken by a newer hint request or
   * by a solve, when cancelled, or when the worker fails.
   */
  hint(view: BoardView): Promise<TileIndex[] | null>;
  /** Abandons the requests in flight, if any. */
  cancel(): void;
  /** Cancels and refuses further requests. */
  dispose(): void;
}

const createWorker: WorkerFactory = ({ onResponse, onError }) => {
  // Written out in full so that Vite sees it and bundles the worker.
  const worker = new Worker(new URL('./solver.worker.ts', import.meta.url), {
    type: 'module',
  });
  worker.addEventListener('message', (event: MessageEvent<WorkerResponse>) => {
    onResponse(event.data);
  });
  worker.addEventListener('error', onError);
  return worker;
};

export function createSolverClient(
  workerFactory: WorkerFactory = createWorker,
): SolverClient {
  let worker: WorkerLike | null = null;
  let pendingSolve: {
    id: number;
    resolve: (result: SolverResult | null) => void;
  } | null = null;
  let pendingHint: {
    id: number;
    resolve: (tiles: TileIndex[] | null) => void;
  } | null = null;
  let lastId = 0;
  let disposed = false;

  const stopWorker = (): void => {
    worker?.terminate();
    worker = null;
  };

  // The work is CPU-bound and cannot be interrupted, so abandoning it means
  // killing its worker. An idle worker is kept for the next request.
  const cancel = (): void => {
    if (pendingSolve === null && pendingHint === null) return;
    const solveWaiting = pendingSolve;
    const hintWaiting = pendingHint;
    pendingSolve = null;
    pendingHint = null;
    stopWorker();
    solveWaiting?.resolve(null);
    hintWaiting?.resolve(null);
  };

  const startWorker = (): WorkerLike =>
    workerFactory({
      onResponse(response) {
        if (response.kind === 'solve') {
          if (pendingSolve === null || response.id !== pendingSolve.id) return;
          const { resolve } = pendingSolve;
          pendingSolve = null;
          resolve(response.result);
        } else {
          if (pendingHint === null || response.id !== pendingHint.id) return;
          const { resolve } = pendingHint;
          pendingHint = null;
          resolve(response.tiles);
        }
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
        pendingSolve = { id, resolve };
        // A worker, not a window: there is no target origin to give.
        // oxlint-disable-next-line unicorn/require-post-message-target-origin
        target.postMessage({ id, kind: 'solve', view });
      });
    },
    hint(view) {
      if (disposed) return Promise.resolve(null);
      // The worker still works through an overtaken hint, since killing it
      // would lose a solve in flight; its answer is then ignored.
      pendingHint?.resolve(null);
      pendingHint = null;
      worker ??= startWorker();
      const id = ++lastId;
      const target = worker;
      return new Promise((resolve) => {
        pendingHint = { id, resolve };
        // oxlint-disable-next-line unicorn/require-post-message-target-origin
        target.postMessage({ id, kind: 'hint', view });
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

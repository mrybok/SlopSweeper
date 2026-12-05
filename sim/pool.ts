/** One worker as the pool sees it. It runs one task at a time. */
export interface PoolWorker<Task> {
  /** Starts a task. One of the handlers given to `Spawn` is called for it. */
  run(task: Task): void;
  terminate(): void;
}

export interface PoolHandlers<Result> {
  /** The task last given to `run` is finished. */
  done(result: Result): void;
  /** The worker cannot go on. The whole run fails. */
  failed(error: Error): void;
}

export type Spawn<Task, Result> = (
  handlers: PoolHandlers<Result>,
) => PoolWorker<Task>;

/**
 * Runs every task on up to `threads` workers and resolves with the results
 * in the order of `tasks`, whichever worker finished first. A worker is given
 * its next task when it reports the last one, so long tasks do not hold up a
 * queue behind them. If a worker fails, the others are stopped and the
 * promise rejects. The workers are terminated either way.
 */
export function runTasks<Task, Result>(
  tasks: readonly Task[],
  threads: number,
  spawn: Spawn<Task, Result>,
  onResult?: (index: number, result: Result) => void,
): Promise<Result[]> {
  return new Promise((resolve, reject) => {
    const results: Result[] = [];
    const workers: PoolWorker<Task>[] = [];
    const starters: (() => void)[] = [];
    let next = 0;
    let finished = 0;
    let settled = false;

    const settle = (conclude: () => void): void => {
      if (settled) return;
      settled = true;
      for (const worker of workers) worker.terminate();
      conclude();
    };
    if (tasks.length === 0) {
      resolve(results);
      return;
    }

    const count = Math.max(1, Math.min(threads, tasks.length));
    for (let w = 0; w < count; w++) {
      let current = -1;
      const worker = spawn({
        done(result) {
          if (settled) return;
          results[current] = result;
          onResult?.(current, result);
          finished++;
          if (finished === tasks.length) settle(() => resolve(results));
          else giveNext();
        },
        failed(error) {
          settle(() => reject(error));
        },
      });
      const giveNext = (): void => {
        if (settled || next >= tasks.length) return;
        current = next++;
        worker.run(tasks[current]!);
      };
      workers.push(worker);
      starters.push(giveNext);
    }
    // Started only once all of them exist, so that a failure stops them all.
    for (const start of starters) start();
  });
}

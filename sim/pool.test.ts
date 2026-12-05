import { describe, expect, it } from 'vitest';
import { runTasks } from './pool';
import type { PoolHandlers, Spawn } from './pool';

/** Workers that finish a task only when the test says so. */
function manualWorkers() {
  const workers: {
    handlers: PoolHandlers<string>;
    task: number | null;
    started: number[];
    terminated: boolean;
  }[] = [];
  const spawn: Spawn<number, string> = (handlers) => {
    const worker = {
      handlers,
      task: null as number | null,
      started: [] as number[],
      terminated: false,
    };
    workers.push(worker);
    return {
      run(task) {
        expect(worker.task, 'a worker was given two tasks at once').toBeNull();
        worker.task = task;
        worker.started.push(task);
      },
      terminate() {
        worker.terminated = true;
      },
    };
  };
  /** Finishes the task worker `w` is on. */
  const finish = (w: number): void => {
    const worker = workers[w]!;
    const task = worker.task!;
    worker.task = null;
    worker.handlers.done(`result of ${task}`);
  };
  return { workers, spawn, finish };
}

describe('runTasks', () => {
  it('returns the results in task order, whatever order they finish in', async () => {
    const { workers, spawn, finish } = manualWorkers();
    const seen: [number, string][] = [];
    const running = runTasks([10, 20, 30, 40, 50], 2, spawn, (index, result) =>
      seen.push([index, result]),
    );
    expect(workers.map((worker) => worker.task)).toEqual([10, 20]);
    finish(1); // 20 is done first; its worker takes 30
    finish(1); // then 30; it takes 40
    finish(0); // 10; its worker takes 50
    finish(0);
    finish(1);
    expect(await running).toEqual([
      'result of 10',
      'result of 20',
      'result of 30',
      'result of 40',
      'result of 50',
    ]);
    expect(seen.map(([index]) => index)).toEqual([1, 2, 0, 4, 3]);
    expect(workers[0]!.started).toEqual([10, 50]);
    expect(workers[1]!.started).toEqual([20, 30, 40]);
    expect(workers.every((worker) => worker.terminated)).toBe(true);
  });

  it('starts no more workers than there are tasks', async () => {
    const { workers, spawn, finish } = manualWorkers();
    const running = runTasks([1, 2], 16, spawn);
    expect(workers).toHaveLength(2);
    finish(0);
    finish(1);
    expect(await running).toEqual(['result of 1', 'result of 2']);
  });

  it('resolves at once when there is nothing to do', async () => {
    const { workers, spawn } = manualWorkers();
    expect(await runTasks([], 4, spawn)).toEqual([]);
    expect(workers).toHaveLength(0);
  });

  it('fails as a whole when a worker fails, and stops the others', async () => {
    const { workers, spawn, finish } = manualWorkers();
    const seen: number[] = [];
    const running = runTasks([1, 2, 3, 4, 5, 6], 3, spawn, (index) =>
      seen.push(index),
    );
    finish(0);
    workers[1]!.handlers.failed(new Error('boom'));
    await expect(running).rejects.toThrow('boom');
    expect(workers.every((worker) => worker.terminated)).toBe(true);

    // What arrives afterwards is ignored and starts nothing.
    const started = workers.map((worker) => worker.started.length);
    finish(2);
    workers[0]!.handlers.failed(new Error('again'));
    expect(workers.map((worker) => worker.started.length)).toEqual(started);
    expect(seen).toEqual([0]);
  });

  it('works with workers that answer before run returns', async () => {
    const terminated: boolean[] = [];
    const spawn: Spawn<number, number> = ({ done }) => {
      const id = terminated.push(false) - 1;
      return {
        run: (task) => done(task * 2),
        terminate: () => {
          terminated[id] = true;
        },
      };
    };
    expect(await runTasks([1, 2, 3, 4, 5], 3, spawn)).toEqual([2, 4, 6, 8, 10]);
    expect(terminated).toEqual([true, true, true]);
  });
});

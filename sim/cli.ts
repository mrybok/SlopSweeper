// Entry point of `pnpm sim`, and of each of its worker threads: the bundle
// starts itself again as a worker, and `isMainThread` tells the two apart.
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import {
  isMainThread,
  parentPort,
  Worker,
  workerData,
} from 'node:worker_threads';
import { POLICIES, policyNamed } from '../src/core/policy';
import type { BoardConfig, StartRule } from '../src/core/types';
import { parseOptions, USAGE, UsageError } from './options';
import type { SimOptions } from './options';
import { emptyRecords, playRange } from './play';
import type { RangeRecords } from './play';
import { runTasks } from './pool';
import type { Spawn } from './pool';
import { formatText, summarise } from './report';

/**
 * Games in one task. Small enough that the workers stay evenly loaded and
 * the progress line moves; large enough that messages cost nothing.
 */
const TASK_GAMES = 25;

/** One policy over a run of consecutive seeds. */
interface Task {
  /** Index into the policies of the run. */
  policy: number;
  /** Index of the first game; its seed is `firstSeed + offset`. */
  offset: number;
  count: number;
}

/** What every worker is told once, when it starts. */
interface WorkerSetup {
  config: BoardConfig;
  start: StartRule;
  firstSeed: number;
  nodeBudget: number | undefined;
  /** Policies travel by name: a function cannot be sent to a thread. */
  policies: string[];
}

function serve(): void {
  const setup = workerData as WorkerSetup;
  const port = parentPort!;
  const solveOptions =
    setup.nodeBudget === undefined ? {} : { nodeBudget: setup.nodeBudget };
  // An error thrown here reaches the main thread as the worker's 'error'.
  port.on('message', (task: Task) => {
    const policy = policyNamed(setup.policies[task.policy]!)!.guess;
    const seed = setup.firstSeed + task.offset;
    port.postMessage(
      playRange(
        setup.config,
        policy,
        seed,
        task.count,
        solveOptions,
        setup.start,
      ),
    );
  });
}

async function run(options: SimOptions): Promise<void> {
  const { games, policies } = options;
  const tasks: Task[] = [];
  for (let offset = 0; offset < games; offset += TASK_GAMES) {
    const count = Math.min(TASK_GAMES, games - offset);
    for (let policy = 0; policy < policies.length; policy++) {
      tasks.push({ policy, offset, count });
    }
  }
  const threads = Math.min(options.threads, tasks.length);

  const setup: WorkerSetup = {
    config: options.config,
    start: options.start,
    firstSeed: options.firstSeed,
    nodeBudget: options.nodeBudget,
    policies,
  };
  const spawn: Spawn<Task, RangeRecords> = ({ done, failed }) => {
    const worker = new Worker(fileURLToPath(import.meta.url), {
      workerData: setup,
    });
    let stopping = false;
    worker.on('message', done);
    worker.on('error', (error) => {
      failed(error instanceof Error ? error : new Error(String(error)));
    });
    worker.on('exit', (code) => {
      if (!stopping) failed(new Error(`a worker stopped early (code ${code})`));
    });
    return {
      // A worker thread, not a window: there is no target origin.
      // oxlint-disable-next-line unicorn/require-post-message-target-origin
      run: (task) => worker.postMessage(task),
      terminate: () => {
        stopping = true;
        void worker.terminate();
      },
    };
  };

  // Results are filed by policy and game, so the order the workers finish in
  // does not show in the output.
  const records = policies.map(() => emptyRecords(games));
  const total = games * policies.length;
  const showProgress = process.stderr.isTTY && !options.json;
  let played = 0;
  const started = performance.now();
  await runTasks(tasks, threads, spawn, (index, result) => {
    const task = tasks[index]!;
    const target = records[task.policy]!;
    target.won.set(result.won, task.offset);
    target.guesses.set(result.guesses, task.offset);
    target.tied.set(result.tied, task.offset);
    target.equals.set(result.equals, task.offset);
    target.solves.set(result.solves, task.offset);
    target.partial.set(result.partial, task.offset);
    played += task.count;
    if (showProgress) process.stderr.write(`\r${played} of ${total} games`);
  });
  const seconds = (performance.now() - started) / 1000;
  if (showProgress) process.stderr.write('\r\x1b[K');

  const summary = summarise({ ...options, threads }, records, seconds);
  console.log(
    options.json ? JSON.stringify(summary, null, 2) : formatText(summary),
  );
}

async function main(): Promise<void> {
  const command = parseOptions(process.argv.slice(2), availableParallelism());
  if (command.kind === 'help') {
    console.log(USAGE);
  } else if (command.kind === 'list') {
    const width = Math.max(...[...POLICIES.keys()].map((name) => name.length));
    for (const [name, policy] of POLICIES) {
      console.log(`${name.padEnd(width)}  ${policy.summary}`);
    }
  } else {
    await run(command.options);
  }
}

if (isMainThread) {
  try {
    await main();
  } catch (error) {
    if (error instanceof UsageError) {
      console.error(`${error.message}\nSee pnpm sim --help.`);
      process.exitCode = 2;
    } else {
      console.error(error);
      process.exitCode = 1;
    }
  }
} else {
  serve();
}

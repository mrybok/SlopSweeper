import { hintTiles } from '../core/policy/lookahead';
import { solve } from '../core/solver';
import type { WorkerRequest, WorkerResponse } from './solverClient';

addEventListener('message', (event: MessageEvent<WorkerRequest>) => {
  const { id, kind, view } = event.data;
  const result = solve(view);
  const response: WorkerResponse =
    kind === 'hint'
      ? { id, kind, tiles: hintTiles(view, result) }
      : { id, kind, result };
  postMessage(response);
});

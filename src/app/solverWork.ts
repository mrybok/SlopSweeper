import { hintTiles } from '../core/policy/hint';
import { progressChances } from '../core/policy/progress';
import { solve } from '../core/solver';
import type { WorkerRequest, WorkerResponse } from './solverClient';

/** What the worker answers to a request. Kept apart from it for the tests. */
export function answer(request: WorkerRequest): WorkerResponse {
  const { id, view } = request;
  const result = solve(view);
  if (request.kind === 'hint') {
    return { id, kind: 'hint', tiles: hintTiles(view, result, request.safety) };
  }
  const progress = request.progress ? progressChances(view, result) : null;
  return { id, kind: 'solve', result, progress };
}

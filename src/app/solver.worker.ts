import { solve } from '../core/solver';
import type { SolveRequest, SolveResponse } from './solverClient';

addEventListener('message', (event: MessageEvent<SolveRequest>) => {
  const { id, view } = event.data;
  const response: SolveResponse = { id, result: solve(view) };
  postMessage(response);
});

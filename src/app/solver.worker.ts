import type { WorkerRequest } from './solverClient';
import { answer } from './solverWork';

addEventListener('message', (event: MessageEvent<WorkerRequest>) => {
  postMessage(answer(event.data));
});

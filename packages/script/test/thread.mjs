// Runs programs in the original's engine for `machines.mjs`, which stops the whole thread when a program hangs.
import { workerData } from 'node:worker_threads';
import { told } from './engine.mjs';

const { port, signal } = workerData;
const wake = () => {
  Atomics.store(signal, 0, 1);
  Atomics.notify(signal, 0);
};
port.on('message', ({ source, tell, ...options }) => {
  let answer;
  try {
    answer = told(source, tell, options);
  } catch {
    answer = 'breaks down';
  }
  port.postMessage(answer);
  wake();
});
wake();

// The original's engine and ours, which both run a program and write down what it comes to.
import {
  MessageChannel,
  receiveMessageOnPort,
  Worker,
} from 'node:worker_threads';
import { builds } from './ours.mjs';
import { world } from './rules.mjs';
import { SHOW } from './stories.mjs';

const { machine } = builds.fast;
/** A program that gives the function that writes values down. */
const TELL = `(() => { ${SHOW} return show })()`;

/** What our machine makes of a program: `gives ..` or `throws ..`. */
export function ours(source, options = {}) {
  const m = machine.Machine_new();
  try {
    const told = evaluate(m, source, options);
    if (!m.isStopped) return told;
  } catch (error) {
    // `detect` also ends a rule for which this thread is too small.
    if (error instanceof RangeError) return 'fills the stack';
    // The time can be over at any moment, also while a value is written down.
    if (!m.isStopped) throw Error(whatFailed(m, error), { cause: error });
  }
  return 'takes too long';
}
function evaluate(m, source, { strict = true, ms = 1000, isTidy = false }) {
  if (isTidy) tidyAlways(m);
  machine.Machine_stopAt(m, world.now() + ms * 1e6, world);
  const show = machine.Machine_evaluate(m, TELL, 'Strict', world);
  const tell = (value) =>
    machine.Machine_call(m, show, undefined, [value], world);
  const rigor = strict ? 'Strict' : 'Loose';
  let told, value;
  try {
    value = machine.Machine_evaluate(m, source, rigor, world);
    told = 'gives ';
  } catch (error) {
    if (error?.type !== 'script.machine.Thrown') throw error;
    value = m.thrown;
    told = 'throws ';
  }
  return told + tell(value);
}
/** What a program threw, for an error that no program should bring about. */
const whatFailed = (m, error) =>
  error?.type === 'script.machine.Thrown'
    ? machine.Machine_toText(m, m.thrown, world)
    : error?.message;

/** Lets a machine free memory at every turn, so that a value that the library forgot to hold is gone at once. */
function tidyAlways(m) {
  const always = (name, value) =>
    Object.defineProperty(m, name, { get: () => value, set() {} });
  always('fuel', -1);
  always('nextCollection', 0);
}

let engine;
/** The same for the original's engine. It hangs on a few programs, so it has a thread of its own. */
export function theirs(source, options = {}) {
  engine ??= start();
  Atomics.store(engine.signal, 0, 0);
  engine.port.postMessage({ source, tell: TELL, ...options });
  const wait = (options.ms ?? 1000) * 4 + 2000;
  const isLate = Atomics.wait(engine.signal, 0, 0, wait) === 'timed-out';
  const answer = isLate ? 'hangs' : receiveMessageOnPort(engine.port).message;
  if (isLate || answer === 'breaks down') {
    engine.worker.terminate();
    engine = undefined;
  }
  return answer;
}
function start() {
  const signal = new Int32Array(new SharedArrayBuffer(4));
  const { port1, port2 } = new MessageChannel();
  const worker = new Worker(new URL('thread.mjs', import.meta.url), {
    workerData: { port: port2, signal },
    transferList: [port2],
    // With the usual stack, endless recursion breaks the engine.
    resourceLimits: { stackSizeMb: 24 },
    // Keeps to itself what it has to say about a breakdown.
    stderr: true,
  });
  worker.unref();
  port1.unref();
  Atomics.wait(signal, 0, 0, 60_000);
  return { worker, port: port1, signal };
}

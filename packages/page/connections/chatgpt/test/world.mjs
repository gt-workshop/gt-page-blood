// A world in which the test says what time it is, what comes by chance, what is on the disk and who answers.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { HOST, START } from './computer.mjs';
import { Theirs } from './theirs.mjs';

/** Files that are as fast as the rest, so that nothing has to wait for the disk. */
function mockFiles(t, files) {
  const get = (path) => {
    if (files().has(path)) return files().get(path);
    throw Object.assign(new Error('private-path'), { code: 'ENOENT' });
  };
  const fake = {
    stat: async (path) => ({ isFile: () => true, size: get(path).length }),
    readFile: async (path) => get(path),
    open: async (path) => ({
      writeFile: async (data) => void files().set(path, data),
      close: async () => {},
    }),
    rename: async (from, to) => {
      files().set(to, get(from));
      files().delete(from);
    },
    unlink: async (path) => {
      get(path);
      files().delete(path);
    },
  };
  for (const [name, work] of Object.entries(fake))
    t.mock.method(fs, name, work);
}

/** How much there is that the original's cryptography, which has threads of its own, isn't through with. */
let puzzles = 0;
function countPuzzles(t) {
  const { subtle } = globalThis.crypto;
  for (const name of ['importKey', 'verify', 'digest']) {
    const own = subtle[name].bind(subtle);
    t.mock.method(subtle, name, async (...given) => {
      puzzles += 1;
      try {
        return await own(...given);
      } finally {
        puzzles -= 1;
      }
    });
  }
}
const isAtWork = () =>
  puzzles > 0 || process.getActiveResourcesInfo().includes('Immediate');

/** Lets the original do all that it can do now. */
export async function settle() {
  for (let calm = 0; calm < 3; calm = isAtWork() ? 0 : calm + 1)
    await new Promise(setImmediate);
}

/** Lets the test say what time it is, what comes by chance and who answers. `journey` gives the one that goes on. */
export function mockWorld(t, journey) {
  mockFiles(t, () => journey().computer.files);
  countPuzzles(t);
  t.mock.method(crypto, 'randomBytes', (n) => journey().computer.draw(n));
  t.mock.method(crypto, 'randomUUID', () => HOST);
  syncBuiltinESMExports();
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: START });
  t.mock.method(performance, 'now', () => Date.now() - START);
  t.mock.method(AbortSignal, 'timeout', (ms) => {
    const late = new AbortController();
    const why = new DOMException('Late', 'TimeoutError');
    setTimeout(() => late.abort(why), ms);
    return late.signal;
  });
  t.mock.method(globalThis, 'fetch', (url, options) =>
    url === '/chatgpt'
      ? Theirs.current.answer(options)
      : journey().openai.fetch(url, options)
  );
}

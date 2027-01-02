// What somebody does with the app in its window, and how long that takes. Nobody sees the app, which hears at its door what
// to do: see apps/native/test/smoke/door.ts. An answer comes when the window has shown what came of everything before it.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { NAME } from '../../apps/native/build/about.ts';
import { programIn } from '../../apps/native/build/program.ts';
import { quit, say } from '../../apps/native/test/smoke/door.ts';
import { EDIT, PROSE } from './draft.mjs';

/** One run: a new folder, a first draft, and the same draft when the app starts again. */
export async function measure(app) {
  const work = await mkdtemp(join(tmpdir(), 'gt-page-bench-'));
  const folder = join(work, NAME);
  try {
    const first = await open(app, folder, write);
    const again = await open(app, folder, () => graded(folder, PROSE + EDIT));
    const { took: coldStart, ...times } = first;
    return { ...times, coldStart, reopen: again.took };
  } finally {
    await rm(work, { force: true, recursive: true, maxRetries: 3 });
  }
}

/** Starts the app and waits until it shows a document. Gives how long that took, with what `use` gives. */
async function open(app, folder, use) {
  const started = performance.now();
  if (process.env.GT_TIMES) console.error(`GT_TIMES ${(Number(process.hrtime.bigint()) / 1e6).toFixed(2)} spawn 0`);
  const program = spawn(programIn(app), [`--user-data-dir=${folder}`], {
    env: { ...process.env, GT_PAGE_AUTOMATION: '1' },
    stdio: 'inherit',
  });
  const ended = once(program, 'exit');
  try {
    await until(folder, (things) => things.some(isDocument));
    const took = performance.now() - started;
    if (process.env.GT_TIMES) console.error(`GT_TIMES ${(Number(process.hrtime.bigint()) / 1e6).toFixed(2)} there ${took.toFixed(1)}`);
    const times = await use(folder);
    await quit(folder);
    const [code] = await ended;
    assert.equal(code, 0, 'The app ends without a mistake');
    return { took, ...times };
  } finally {
    program.kill('SIGKILL');
  }
}

/** Inserts the text, waits for its grade, types the edit and waits again. */
async function write(folder) {
  await say(folder, `copy ${PROSE}`);
  const inserted = performance.now();
  await say(folder, 'key Mod+v');
  await graded(folder, PROSE);
  const initialGrade = performance.now() - inserted;
  const typing = [];
  let typed;
  for (const letter of EDIT) {
    await pause(20);
    typed = performance.now();
    await say(folder, `type ${letter}`);
    await say(folder, 'version');
    typing.push(performance.now() - typed);
  }
  await graded(folder, PROSE + EDIT);
  const regrade = performance.now() - typed;
  await until(folder, (things) => find(things, 'Text', 'Saved'));
  return { initialGrade, regrade, typing };
}

/** Waits for the grade of a text, whose last passive has a note beside it then. */
function graded(folder, text) {
  const words = text.split(' ').length.toLocaleString('en-US');
  const passive = text.match(/\bwas (?:later )?\w+ed\b/g).at(-1);
  return until(
    folder,
    (things) =>
      find(things, 'Text', `${words} words`) &&
      things.some(({ name }) => name.includes('· Grade ')) &&
      things.some(({ name }) => name.startsWith(`Passive voice “${passive}”`))
  );
}

const find = (things, role, name) =>
  things.find((one) => one.role === role && one.name === name);
const isDocument = ({ role, h }) => role === 'Article' && h > 0;

/** Asks what is in the window until it is right. Before the app has a door, nobody answers. */
async function until(folder, isRight) {
  for (const end = performance.now() + 15_000; performance.now() < end; ) {
    const answer = await say(folder, 'things');
    const things = answer && JSON.parse(answer);
    if (things && isRight(things)) return things;
    if (!things) await pause(1);
  }
  throw new Error('The app took too long');
}

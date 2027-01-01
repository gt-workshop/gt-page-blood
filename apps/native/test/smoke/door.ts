/**
 * Starts the packaged app unseen and says at its door what it has to do. See
 * `packages/app/native/automation.blood` for what it understands.
 */
import assert from 'node:assert/strict';
import { spawn, type StdioOptions } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestContext } from 'node:test';
import { setTimeout as pause } from 'node:timers/promises';
import { NAME } from '../../build/about.ts';
import { dist } from '../../build/folders.ts';
import { HERE, programIn } from '../../build/program.ts';

/** The app that `pnpm build` makes. Another one goes by `APP=PATH`. */
export const APP =
  process.env.APP ??
  join(dist, process.platform === 'darwin' ? `${NAME}.app` : `${NAME}-${HERE}`);
/** What starts it. An AppImage starts the program in it, and goes by `PROGRAM=PATH`. */
export const PROGRAM = process.env.PROGRAM || programIn(APP);

export const resourcesIn = (app: string) =>
  join(app, process.platform === 'darwin' ? 'Contents/Resources' : 'resources');

/** An empty folder that is gone after the test. */
export function folderFor(t: TestContext) {
  const folder = mkdtempSync(join(tmpdir(), 'gt-page-smoke-'));
  t.after(() => rmSync(folder, { recursive: true, maxRetries: 5 }));
  return folder;
}
/** Where the app keeps its data. It isn’t there yet, as on a computer where nobody has started the app. */
export const homeFor = (t: TestContext) => join(folderFor(t), NAME);

/** How long anything may take, in milliseconds. A busy computer needs some of it. */
const LIMIT = 30_000;

/** Waits until there is something else than `undefined`. */
export async function until<T>(
  what: string,
  look: () => Promise<T | undefined> | T | undefined
): Promise<T> {
  for (const end = Date.now() + LIMIT; Date.now() < end; await pause(20)) {
    const found = await look();
    if (found !== undefined) return found;
  }
  throw new Error(`It took too long until ${what}`);
}

/** Says a line to the app that keeps its data in this folder, and gives the answer. */
export const tell = (folder: string, line: string) =>
  until(`the app heard “${line}”`, () => say(folder, line));

/** Chooses the last line of the app’s menus, which each system has words of its own for. */
const quitNow = (folder: string) =>
  tell(
    folder,
    `choose ${{ darwin: `Quit ${NAME}`, win32: 'Exit' }[process.platform as string] ?? 'Quit'}`
  );
/** The same once everything is saved. */
export async function quit(folder: string) {
  await until(
    'everything was saved',
    async () => (await tell(folder, 'unsaved')) === 'false' || undefined
  );
  return quitNow(folder);
}

/** Nothing comes back from an app that isn’t there yet or just ends. */
export async function say(folder: string, line: string) {
  let door: string;
  try {
    door = readFileSync(join(folder, 'files/door'), 'utf8');
  } catch {
    return undefined;
  }
  const [port, secret] = door.split(' ');
  const app = connect(Number(port), '127.0.0.1');
  let answer = '';
  app.setEncoding('utf8').on('data', (text) => (answer += text));
  app.on('error', () => {});
  app.write(`${secret} ${line}\n`);
  await new Promise((done) => app.on('close', done));
  return answer.endsWith('\n') ? answer.slice(0, -1) : undefined;
}

/** Lets the app make a mistake, and waits until that has ended it. */
export async function fail(folder: string, ended: Promise<number | null>) {
  await tell(folder, 'version');
  assert.equal(await say(folder, 'fail'), undefined);
  assert.equal(await ended, 101);
}

/**
 * Starts an app that nobody sees, with these settings in its environment. What is in `first` stands in front of its own arguments,
 * because a Mac takes settings there. What the app says goes where `stdio` leads. `ended` has its code.
 */
export function start(
  t: TestContext,
  folder: string,
  path = PROGRAM,
  settings: NodeJS.ProcessEnv = {},
  first: string[] = [],
  stdio: StdioOptions = 'inherit'
) {
  const program = spawn(path, [...first, `--user-data-dir=${folder}`], {
    env: { ...process.env, ...settings, GT_PAGE_AUTOMATION: '1' },
    stdio,
  });
  t.after(() => program.kill('SIGKILL'));
  const ended = once(program, 'exit').then(([code]) => code as number | null);
  return {
    program,
    ended,
    tell: (line: string) => tell(folder, line),
    /** Gives the code that the app ends with. */
    quit: async () => ((await quit(folder)) === 'true' ? ended : undefined),
    /** The same, without waiting for what isn’t saved yet. */
    quitNow: async () =>
      (await quitNow(folder)) === 'true' ? ended : undefined,
  };
}

/** What the app’s updater does now, once it does one of these. */
export const phase = (folder: string, wanted: RegExp) =>
  until(`the updater was ${wanted.source}`, async () => {
    const now = await say(folder, 'updates');
    return now !== undefined && wanted.test(now) ? now : undefined;
  });

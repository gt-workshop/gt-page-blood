/**
 * Starts the packaged app unseen and says at its door what it has to do. See
 * `packages/app/native/automation.blood` for what it understands.
 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestContext } from 'node:test';
import { setTimeout as pause } from 'node:timers/promises';
import { NAME } from '../../build/about.ts';
import { LINUX_PROGRAM } from '../../build/app.ts';
import { dist } from '../../build/folders.ts';
import { HERE } from '../../build/program.ts';

/** The app that `pnpm build` makes. Another one goes by `APP=PATH`. */
export const APP =
  process.env.APP ??
  join(dist, process.platform === 'darwin' ? `${NAME}.app` : `${NAME}-${HERE}`);

/** The program of an app that lies in this folder. */
export function programIn(app: string) {
  if (process.platform === 'darwin') return join(app, 'Contents/MacOS', NAME);
  const isWindows = process.platform === 'win32';
  return join(app, isWindows ? `${NAME}.exe` : LINUX_PROGRAM);
}
export const resourcesIn = (app: string) =>
  join(app, process.platform === 'darwin' ? 'Contents/Resources' : 'resources');

/** An empty folder that is gone after the test. */
export function folderFor(t: TestContext) {
  const folder = mkdtempSync(join(tmpdir(), 'gt-page-smoke-'));
  t.after(() => rmSync(folder, { recursive: true, maxRetries: 5 }));
  return folder;
}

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
export const quit = (folder: string) =>
  tell(
    folder,
    `choose ${{ darwin: `Quit ${NAME}`, win32: 'Exit' }[process.platform as string] ?? 'Quit'}`
  );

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

/** Starts an app that nobody sees. `ended` has its code. */
export function start(
  t: TestContext,
  folder: string,
  app = APP,
  args: string[] = []
) {
  const program = spawn(
    programIn(app),
    [`--user-data-dir=${folder}`, ...args],
    { env: { ...process.env, GT_PAGE_AUTOMATION: '1' }, stdio: 'inherit' }
  );
  t.after(() => program.kill('SIGKILL'));
  const ended = once(program, 'exit').then(([code]) => code as number | null);
  return {
    program,
    ended,
    tell: (line: string) => tell(folder, line),
    /** Gives the code that the app ends with. */
    quit: async () => ((await quit(folder)) === 'true' ? ended : undefined),
  };
}

/** What the app’s updater does now, once it does one of these. */
export const phase = (folder: string, wanted: RegExp) =>
  until(`the updater was ${wanted.source}`, async () => {
    const now = await say(folder, 'updates');
    return now !== undefined && wanted.test(now) ? now : undefined;
  });

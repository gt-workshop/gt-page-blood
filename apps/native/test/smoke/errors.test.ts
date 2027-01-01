/** Lets a mistake end the app, and looks at what there is to read about it. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { text } from 'node:stream/consumers';
import { test, type TestContext } from 'node:test';
import { homeFor, PROGRAM, say, start, tell, until } from './door.ts';
import { pageOf } from './page.ts';

/** The line about a start, and the one about the mistake in automation.blood. Libraries of the system may say something too. */
const START = String.raw`\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ GT Page \d+\.\d+\.\d+\S* on (Darwin|Linux|Windows) \d+\.\d+\.\d+\S*\n`;
const MISTAKE = String.raw`blood trap: bounds_check in app\.native:app\.native\.App\.obeys at packages[\\/]app[\\/]native[\\/]automation\.blood:\d+: index \d+ out of bounds for len \d+\n`;
const BOTH = new RegExp(`^${START}(.*\n)*${MISTAKE}`);

const fileIn = (folder: string) => join(folder, 'errors.txt');
const read = (folder: string) => readFileSync(fileIn(folder), 'utf8');

/** Starts the app so that nobody reads what it says, as after a click. */
const click = (t: TestContext, folder: string) =>
  start(t, folder, undefined, {}, [], 'ignore');

/** Lets it make a mistake, and waits until that has ended it. */
async function fail(folder: string, ended: Promise<number | null>) {
  await tell(folder, 'version');
  assert.equal(await say(folder, 'fail'), undefined);
  assert.equal(await ended, 101);
}

test('after a mistake the document is there, and a file says what it was', async (t) => {
  const folder = homeFor(t);
  const app = click(t, folder);
  const page = pageOf(folder);
  await page.find('Button', 'Welcome to GT Page · GT Page document');
  await app.tell('choose New Document');
  await page.find('Button', 'Untitled · GT Page document');
  await page.type('Bread');
  await until(
    'it was saved',
    async () => (await app.tell('unsaved')) === 'false' || undefined
  );
  await fail(folder, app.ended);
  const first = read(folder);
  assert.match(first, BOTH);
  // Only the person can read it, and nothing that they have written is in there.
  assert.ok(!first.includes('Bread'), first);
  if (process.platform !== 'win32')
    assert.equal(statSync(fileIn(folder)).mode & 0o777, 0o600);

  const next = click(t, folder);
  await page.find('Button', 'Bread · GT Page document');
  assert.equal(await next.quit(), 0);
  const both = read(folder);
  assert.ok(both.startsWith(first), both);
  assert.match(both.slice(first.length), new RegExp(`^${START}`));
});

test('whoever reads what the app says gets it instead of the file', async (t) => {
  const folder = homeFor(t);
  const app = start(t, folder, undefined, {}, [], ['ignore', 'ignore', 'pipe']);
  const said = text(app.program.stderr!);
  await fail(folder, app.ended);
  assert.match(await said, new RegExp(MISTAKE));
  assert.ok(!existsSync(fileIn(folder)));
});

/** Starts it through the shell of Windows, as a click does, and gives its code. */
async function open(folder: string) {
  const said = `'"--user-data-dir=${folder}"'`;
  const command = `exit (Start-Process -Wait -PassThru '${PROGRAM}' ${said}).ExitCode`;
  const shell = spawn('powershell', ['-NoProfile', '-Command', command], {
    env: { ...process.env, GT_PAGE_AUTOMATION: '1' },
    stdio: 'ignore',
  });
  const [code] = await once(shell, 'exit');
  return code as number | null;
}
test(
  'Windows has nothing that the app could write to after a click',
  { skip: process.platform !== 'win32' },
  async (t) => {
    const folder = homeFor(t);
    await fail(folder, open(folder));
    assert.match(read(folder), BOTH);
  }
);

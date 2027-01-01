/** Ends the app in its first seconds in every way there is, and looks at which document the next start opens. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { fail, homeFor, start, until } from './door.ts';
import { pageOf } from './page.ts';

const DOCUMENT = ' · GT Page document';
const SENTENCE =
  'GT Page closed unexpectedly the last time it opened. Your documents are in the library.';
const isWindows = process.platform === 'win32';

/** Somebody who has written “Bread” in the document that was open last. */
async function writer(t: TestContext) {
  const folder = homeFor(t);
  const app = start(t, folder);
  const page = pageOf(folder);
  await page.find('Button', `Welcome to GT Page${DOCUMENT}`);
  await app.tell('choose New Document');
  await page.find('Button', `Untitled${DOCUMENT}`);
  await page.type('Bread');
  assert.equal(await app.quit(), 0);
  const names = async () => (await page.things()).map(({ name }) => name);
  return {
    folder,
    open: () => start(t, folder),
    /** The documents in the library, once one with so many words is open, and whether the app says that it had closed. */
    sees: async (words: string) => {
      await page.find('Text', words);
      const all = await names();
      return {
        documents: all
          .filter((name) => name.endsWith(DOCUMENT))
          .map((name) => name.slice(0, -DOCUMENT.length)),
        isTold: all.includes(SENTENCE),
      };
    },
  };
}

test('after mistakes in the first seconds a blank document opens, and the app says why', async (t) => {
  const { folder, open, sees } = await writer(t);
  const before = open();
  const { documents } = await sees('1 word');
  assert.ok(documents.includes('Untitled'));
  await fail(folder, before.ended);
  await fail(folder, open().ended);

  // The library has a blank one from the beginning, so it doesn't get another.
  const app = open();
  assert.deepEqual(await sees('0 words'), { documents, isTold: true });
  assert.equal(await app.quit(), 0);

  // That one was open last, and all else is forgotten.
  const next = open();
  assert.deepEqual(await sees('0 words'), { documents, isTold: false });
  assert.equal(await next.quit(), 0);
});

/** Says to the windows of a program what Windows does at the end of somebody’s session. */
function logOut(id: number) {
  const code = `using System; using System.Runtime.InteropServices;
    public static class Session {
      delegate bool Look(IntPtr window, IntPtr none);
      [DllImport("user32")] static extern bool EnumWindows(Look look, IntPtr none);
      [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint id);
      [DllImport("user32")] static extern IntPtr SendMessage(IntPtr window, uint message, IntPtr one, IntPtr two);
      public static void End(uint wanted) {
        EnumWindows((window, none) => {
          uint id;
          GetWindowThreadProcessId(window, out id);
          if (id == wanted) SendMessage(window, 0x16, (IntPtr)1, IntPtr.Zero);
          return true;
        }, IntPtr.Zero);
      }
    }`;
  const command = `Add-Type -TypeDefinition '${code}'; [Session]::End(${id})`;
  execFileSync('powershell', ['-NoProfile', '-Command', command]);
}

test('whoever quits in the first seconds finds the last document open', async (t) => {
  const { folder, open, sees } = await writer(t);
  assert.equal(await open().quit(), 0);

  // The end of somebody's session isn't a mistake either.
  const other = open();
  await other.tell('version');
  if (isWindows) logOut(other.program.pid!);
  other.program.kill('SIGTERM');
  await other.ended;

  // A mistake that comes after the first seconds has nothing to do with the document.
  const app = open();
  assert.ok(!(await sees('1 word')).isTold);
  await until('the start was over', () =>
    existsSync(join(folder, 'starting')) ? undefined : true
  );
  await fail(folder, app.ended);

  const next = open();
  assert.ok(!(await sees('1 word')).isTold);
  assert.equal(await next.quit(), 0);
});

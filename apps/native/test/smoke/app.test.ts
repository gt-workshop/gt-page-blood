/** Starts the packaged app as a person would, except that nobody sees it. */
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { APP, homeFor, resourcesIn, start } from './door.ts';

type Line = { depth: number; label: string; isAllowed: boolean };

test('the app starts, has its menus and ends', async (t) => {
  const folder = homeFor(t);
  const app = start(t, folder);
  const about = join(resourcesIn(APP), 'about.json');
  const { version } = JSON.parse(readFileSync(about, 'utf8'));
  assert.equal(await app.tell('version'), version);
  assert.equal(await app.tell('window'), 'true');
  const lines: Line[] = JSON.parse(await app.tell('menus'));
  const allowed = new Map(
    lines.map(({ label, isAllowed }) => [label, isAllowed])
  );
  for (const label of [
    'New Document',
    'Import Document…',
    'Reload',
    'Zoom In',
    'Reload in Safe Mode',
  ])
    assert.equal(allowed.get(label), true, label);
  // Nobody but the person can read what the app keeps.
  if (process.platform !== 'win32') {
    assert.equal(statSync(join(folder, 'files')).mode & 0o777, 0o700);
    assert.equal(statSync(join(folder, 'files/door')).mode & 0o777, 0o600);
  }
  assert.equal(await app.quit(), 0);
  assert.ok(!existsSync(join(folder, 'files/door')));
});

test('a second start leaves the work to the first', async (t) => {
  const folder = homeFor(t);
  const first = start(t, folder);
  await first.tell('version');
  assert.equal(await start(t, folder).ended, 0);
  assert.equal(await first.tell('window'), 'true');
  assert.equal(await first.quit(), 0);
  // The next one doesn't wait for anybody.
  assert.equal(await start(t, folder).quit(), 0);
});

test('an app that was killed doesn’t stand in the way of the next', async (t) => {
  const folder = homeFor(t);
  const first = start(t, folder);
  await first.tell('version');
  first.program.kill('SIGKILL');
  await first.ended;
  const next = start(t, folder);
  assert.equal(await next.tell('window'), 'true');
  assert.equal(await next.quit(), 0);
});

test(
  'a computer without a driver for its graphics card draws with the processor',
  { skip: process.platform !== 'linux' },
  async (t) => {
    const folder = homeFor(t);
    const nothing = { VK_DRIVER_FILES: '/none', VK_ICD_FILENAMES: '/none' };
    const app = start(t, folder, undefined, nothing);
    assert.equal(await app.tell('window'), 'true');
    assert.equal(await app.quit(), 0);
  }
);

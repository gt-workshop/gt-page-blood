// What the original showed in an earlier run only counts as long as nothing has changed that it depends on.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const cache = mkdtempSync(join(tmpdir(), 'gt-page-kept-'));
process.env.GT_PAGE_CACHE = cache;
const { openKept } = await import('../kept.mjs');
const { sources } = await import('../app/build.mjs');

let page = '';
const server = createServer((_, response) => response.end(page));
await new Promise((resolve) => server.listen(0, 'localhost', resolve));
const url = `http://localhost:${server.address().port}`;
after(() => {
  server.close();
  rmSync(cache, { recursive: true });
});

const built = (hash, time = 1767225600000) =>
  `<script src="/assets/index-${hash}.js"></script>${time}`;
const scene = { file: 'toolbar.mjs', group: 'toolbar', name: 'bold' };
const shown = {
  captures: [
    {
      name: 'at rest',
      picture: Buffer.from([137, 80, 78, 71]),
      parts: { page: ['html', '  body'], stored: [] },
    },
  ],
};

test('a play comes back as it was, also at another time', async () => {
  page = built('aaaaaaaa');
  (await openKept(url, {})).keep(scene, shown);
  page = built('aaaaaaaa', 1798761600000);
  const { captures, isKept } = (await openKept(url, {})).find(scene);
  assert.deepEqual(captures, shown.captures);
  assert.ok(isKept);
});

test('it is gone with another build, other options or another scene', async () => {
  page = built('aaaaaaaa');
  const without = { without: '.toolbar' };
  assert.equal((await openKept(url, without)).find(scene), undefined);
  const kept = await openKept(url, {});
  assert.equal(kept.find({ ...scene, name: 'italic' }), undefined);
  assert.equal(kept.find({ ...scene, file: 'typing.mjs' }), undefined);
  page = built('bbbbbbbb');
  assert.equal((await openKept(url, {})).find(scene), undefined);
});

test('everything can be played again, and is kept for the next time', async () => {
  page = built('cccccccc');
  const fresh = await openKept(url, {}, true);
  fresh.keep(scene, shown);
  assert.equal(fresh.find(scene), undefined);
  assert.ok((await openKept(url, {})).find(scene));
});

test('a play that ended early is not kept', async () => {
  page = built('dddddddd');
  const kept = await openKept(url, {});
  kept.keep(scene, { ...shown, failure: { message: 'too slow' } });
  assert.equal(kept.find(scene), undefined);
});

test('a server for development may change at any time', async () => {
  page = '<script type="module" src="/src/main.ts"></script>';
  assert.equal(await openKept(url, {}), undefined);
});

test('it depends on nothing that a build makes', () => {
  const root = fileURLToPath(new URL('../../..', import.meta.url));
  const known = new Set(
    String(execFileSync('git', ['ls-files'], { cwd: root })).split('\n')
  );
  const names = sources().filter((_, i) => i % 2 === 0);
  assert.ok(names.includes('apps/page/src/library/storage.ts'));
  assert.deepEqual(
    names.filter((name) => !known.has(name)),
    []
  );
});

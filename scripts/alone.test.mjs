import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const alone = fileURLToPath(new URL('./alone.mjs', import.meta.url));
/** Runs `pnpm alone` with these words, in a folder that nobody else uses. */
function runAlone(t, words, prepare = () => {}) {
  const cache = mkdtempSync(join(tmpdir(), 'alone-'));
  t.after(() => rmSync(cache, { recursive: true }));
  prepare(cache);
  return spawnSync(process.execPath, [alone, ...words], {
    env: {
      ...process.env,
      ...{ CI: '', GT_PAGE_HAS_TURN: '', GT_PAGE_CACHE: cache },
    },
    encoding: 'utf8',
    // For one that waits although it shouldn't.
    timeout: 120_000,
  });
}

test('whoever mistypes a name hears that without a wait', (t) => {
  const run = runAlone(t, ['json,jsno', 'check'], (cache) => {
    // More stand in line than any computer lets run.
    mkdirSync(join(cache, 'turns'));
    for (let i = 0; i < 1000; i++)
      writeFileSync(join(cache, `turns/${Date.now() - i}-${process.pid}`), '');
  });
  assert.equal(run.stderr, 'There is no package jsno in packages/jsno\n');
  assert.equal(run.status, 1);
});

test('a package comes with those that only its tests need', (t) => {
  const list = [process.execPath, '-p', "fs.readdirSync('packages').join()"];
  const packagesFor = (name) =>
    runAlone(t, [name, ...list])
      .stdout.trim()
      .split(',');
  // One test names `json` for a program of its own, and another one takes helpers from those of `library`.
  const script = packagesFor('script');
  assert.ok(script.includes('json') && !script.includes('library'));
  assert.ok(packagesFor('rules').includes('library'));
  // A third one builds the page that it compares a window with.
  const page = "fs.existsSync('packages/view/dom/trial')";
  const run = runAlone(t, ['view.native', process.execPath, '-p', page]);
  assert.equal(run.stdout, 'true\n');
});

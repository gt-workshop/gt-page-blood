import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const alone = fileURLToPath(new URL('./alone.mjs', import.meta.url));

test('whoever mistypes a name hears that without a wait', (t) => {
  const cache = mkdtempSync(join(tmpdir(), 'alone-'));
  t.after(() => rmSync(cache, { recursive: true }));
  // More stand in line than any computer lets run.
  mkdirSync(join(cache, 'turns'));
  for (let i = 0; i < 1000; i++)
    writeFileSync(join(cache, `turns/${Date.now() - i}-${process.pid}`), '');
  const run = spawnSync(process.execPath, [alone, 'json,jsno', 'check'], {
    env: {
      ...process.env,
      ...{ CI: '', GT_PAGE_HAS_TURN: '', GT_PAGE_CACHE: cache },
    },
    encoding: 'utf8',
    timeout: 20_000,
  });
  assert.equal(run.stderr, 'There is no package jsno in packages/jsno\n');
  assert.equal(run.status, 1);
});

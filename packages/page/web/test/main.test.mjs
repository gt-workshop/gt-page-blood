// The program of the website. Everything in it has to become JavaScript, also what no other test builds.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../..', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'page-'));
after(() => rmSync(dir, { recursive: true }));

test('the program for the browser can be built', () => {
  const args = ['build', 'page.web.main', '--emit', 'js', '--fast', '-o', dir];
  execFileSync(join(root, 'tools/bloodjs/bloodjs'), args, {
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  assert.ok(readdirSync(join(dir, 'page')).includes('web.js'));
});

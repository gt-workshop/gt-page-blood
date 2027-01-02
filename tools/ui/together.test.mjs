import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { uiIn } from './native.mjs';

test('what is made together is all made, once and at the same time', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'together-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const source = fileURLToPath(new URL('together.c', import.meta.url));
  const program = join(dir, 'program');
  const warnings = ['-Wall', '-Wextra', '-Werror'];
  execFileSync('clang', [
    ...['-std=c23', '-O1', ...warnings, '-I', uiIn(dir), source],
    ...['-pthread', '-o', program],
  ]);
  const lines = execFileSync(program, { encoding: 'utf8', timeout: 60_000 });
  assert.deepEqual(lines.trim().split('\n'), [
    '0 things: 0 wrong',
    '1 things: 0 wrong',
    '2 things: 0 wrong',
    '12 things: 0 wrong',
    '1000 things: 0 wrong',
    'from 2 to 5: 0 0 1 1 1 0',
    'two of them met',
  ]);
});

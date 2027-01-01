import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { uiIn } from './native.mjs';

test('a window on Wayland asks to come to the front', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'front-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const source = fileURLToPath(new URL('front.c', import.meta.url));
  const program = join(dir, 'program');
  const warnings = ['-Wall', '-Wextra', '-Werror'];
  const headers = join(uiIn(dir), 'linux');
  execFileSync('clang', [
    ...['-std=c23', ...warnings, '-I', headers, source, '-o', program],
  ]);
  const lines = execFileSync(program, { encoding: 'utf8' }).trim().split('\n');
  assert.deepEqual(lines, [
    'a new window:',
    'a new one with a token: activate(given, the window)',
    'without a token: get_activation_token() commit()',
    'once more before its own has come:',
    'it comes: destroy() activate(own, the window)',
    'with a token, after a click: activate(given, the window) get_activation_token() set_serial(7, the keyboard) commit()',
    'which has brought it to the front: destroy()',
    'in front:',
    'for another program: get_activation_token() set_serial(7, the keyboard) set_surface(the window) commit() destroy() for the browser',
    'a desktop that has none: nothing',
  ]);
});

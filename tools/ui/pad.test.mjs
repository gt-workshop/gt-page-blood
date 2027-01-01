import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { uiIn } from './native.mjs';

test('a window on Wayland hears when two fingers rest on a touchpad', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'pad-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const source = fileURLToPath(new URL('pad.c', import.meta.url));
  const program = join(dir, 'program');
  const warnings = ['-Wall', '-Wextra', '-Werror'];
  const headers = join(uiIn(dir), 'linux');
  execFileSync('clang', [
    ...['-std=c23', ...warnings, '-I', headers, source, '-o', program],
  ]);
  const lines = execFileSync(program, { encoding: 'utf8' }).trim().split('\n');
  assert.deepEqual(lines, [
    'without a mouse:',
    'with one: get_hold_gesture',
    'fingers rest: phase 1, 30 ms ago',
    'where time is counted in another way: phase 1, 0 ms ago',
    'they leave:',
    'over another window:',
    'the mouse goes: destroy at the end',
    'the window closes: release at the end',
    'nothing is left',
  ]);
});

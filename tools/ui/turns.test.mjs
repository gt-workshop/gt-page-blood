import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { uiIn } from './native.mjs';

test('a window on X11 scrolls as far as a touchpad and a wheel say', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'turns-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const source = fileURLToPath(new URL('turns.c', import.meta.url));
  const program = join(dir, 'program');
  const warnings = ['-Wall', '-Wextra', '-Werror'];
  const headers = join(uiIn(dir), 'linux');
  execFileSync('clang', [
    ...['-std=c23', ...warnings, '-I', headers, source, '-o', program, '-lm'],
  ]);
  const lines = execFileSync(program, { encoding: 'utf8' }).trim().split('\n');
  assert.deepEqual(lines, [
    'a mouse moves: mouse at 0 0, asked for 0',
    'fingers come: and a button that says nothing new, asked for 2',
    'they go on: fingers 0 -6.5 begin fingers 0 -93.5 and a button that says nothing new fingers 0 0 leave fingers 10 0 begin',
    'they leave: fingers 0 0 leave',
    'the mouse has been elsewhere: fingers 0 10 begin',
    'a wheel turns: and a button that counts wheel 0 -120 and a button that says nothing new wheel 0 240 and a button that says nothing new',
    'by less than a notch: wheel 0 -30 wheel 0 -90 and a button that says nothing new',
    'a button alone: counts',
    'another device comes: fingers 0 0 leave asked for 4',
  ]);
});

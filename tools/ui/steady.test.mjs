import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { uiIn } from './native.mjs';

// A processor draws most of a picture with much smaller shaders. Nobody may see where.
test('what a processor draws the plain way is what the shaders make of it', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'steady-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const source = fileURLToPath(new URL('steady.c', import.meta.url));
  const program = join(dir, 'program');
  const warnings = ['-Wall', '-Wextra', '-Werror'];
  // A number that doesn't fit ends the program. An ARM processor makes 0 of a negative one, and Intel's four billion.
  const fits = [
    '-fsanitize=float-cast-overflow',
    '-fsanitize-trap=float-cast-overflow',
  ];
  const ui = uiIn(dir);
  execFileSync('clang', [
    ...['-std=c23', '-O1', ...warnings, ...fits],
    ...['-I', join(ui, 'linux'), '-I', ui],
    ...[source, '-lm', '-o', program],
  ]);
  const lines = execFileSync(program, { encoding: 'utf8' }).trim().split('\n');
  assert.deepEqual(lines, [
    '0 pixels wrong, 0 drawn twice, 0 never, 0 left out',
    'in parts: most of what is large',
    'a film in a box with round corners: 90% drawn the plain way',
    'a card with a line: 84% drawn the plain way',
    'a button: 0% drawn the plain way',
    'a stripe: 100% drawn the plain way',
    'a button needs a shader that knows round corners and lines',
    'a menu needs a shader that knows shadows too',
    'a shadow with straight corners needs a shader that knows everything',
    'a glow needs a shader that knows everything',
    'a corner as Apple draws it needs a shader that knows everything',
    'a letter is still',
    'one that a straight edge cuts is still',
    'one that a round corner cuts is not still',
    'one that fades out is not still',
    'an emoji is not still',
    'one between two pixels is not still',
    'one that is shown larger is not still',
  ]);
});

import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { uiIn } from './native.mjs';

const flags = spawnSync(
  'pkg-config',
  ['--cflags', '--libs', 'fontconfig', 'freetype2'],
  { encoding: 'utf8' }
);

// Each letter here fills one pixel, so what is beside it comes from making the stripes soft. Red, green and blue stand in this
// order for each pixel, and a slash between the rows.
test(
  'letters use the stripes of the pixels as fontconfig asks for it',
  { skip: flags.status !== 0 && 'This needs the headers of FreeType' },
  (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'stripes-'));
    t.after(() => rmSync(dir, { recursive: true }));
    const source = fileURLToPath(new URL('stripes.c', import.meta.url));
    const program = join(dir, 'program');
    execFileSync('clang', [
      ...['-std=c23', '-Wall', '-Wextra', '-Werror'],
      ...['-I', join(uiIn(dir), 'linux'), source],
      ...[...flags.stdout.trim().split(/\s+/), '-lm', '-o', program],
    ]);
    const lines = execFileSync(program, { encoding: 'utf8' })
      .trim()
      .split('\n');
    assert.deepEqual(lines, [
      'Ubuntu: rgb',
      'blue comes first: bgr',
      'on its side: vrgb',
      'on its other side: vbgr',
      'somebody wants none: none',
      'hard edges: none',
      'Debian and Fedora: none',
      'only the desktop asks: bgr',
      'what desktops call them: rgb bgr vrgb vbgr none none none',
      'rgb from 0, 2: 0 7 95, 183 247 183, 95 7 0',
      'bgr from 0, 2: 95 7 0, 183 247 183, 0 7 95',
      'vrgb from 1, 3: 0 7 95 / 183 247 183 / 95 7 0',
      'vbgr from 1, 3: 95 7 0 / 183 247 183 / 0 7 95',
      'rgb from 0, 2: 0 0 80, 168 240 168, 80 0 0',
      'rgb from 0, 2: 0 0 95, 168 240 183, 80 0 0',
    ]);
  }
);

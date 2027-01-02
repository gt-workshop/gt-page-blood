// Tries gt_page_painted.h of pictures-painted-linux.patch with Fedora's font for emoji and with Mozilla's, which has the older
// kind of drawings. They aren't in the repository.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { uiIn } from './native.mjs';

const fonts = process.env.EMOJI_FONTS?.split(' ');

test(
  'emoji that are drawings have their colors on Linux',
  {
    skip:
      !fonts && 'This needs Linux and the paths of both fonts in EMOJI_FONTS',
  },
  (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'painted-'));
    t.after(() => rmSync(dir, { recursive: true }));
    const program = join(dir, 'program');
    const libraries = execFileSync(
      'pkg-config',
      ['--cflags', '--libs', 'freetype2', 'harfbuzz', 'fontconfig'],
      { encoding: 'utf8' }
    );
    execFileSync('clang', [
      // The program doesn't use all functions of the headers.
      ...['-std=c23', '-Wall', '-Wextra', '-Werror', '-Wno-unused-function'],
      ...['-I', join(uiIn(dir), 'linux'), '-o', program],
      fileURLToPath(new URL('painted.c', import.meta.url)),
      ...[...libraries.trim().split(/\s+/), '-lm'],
    ]);
    for (const font of fonts) {
      const lines = execFileSync(program, [font], { encoding: 'utf8' });
      assert.deepEqual(lines.trim().split('\n'), [
        '1F600: in color',
        '2764: in color',
        '1F308: in color',
        '20: left alone',
      ]);
    }
  }
);

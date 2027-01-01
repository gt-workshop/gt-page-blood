import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { layOut } from './ui.mjs';

const PROGRAM = fileURLToPath(new URL('held-keys.m', import.meta.url));
const FRAMEWORKS =
  'Cocoa Metal QuartzCore CoreText ImageIO UniformTypeIdentifiers Carbon CoreVideo IOSurface'.split(
    ' '
  );

/** Builds the program with our `ui`, runs it, and gives the lines that it prints. */
function run(dir) {
  layOut(join(dir, 'ui'));
  const mac = join(dir, 'ui/ui/mac');
  const out = join(dir, 'held-keys');
  const sources = ['shell_mac.m', 'metal_mac.m', 'a11y_mac.m'];
  execFileSync('xcrun', [
    ...['clang', '-std=c23', '-fobjc-arc', '-Wall', '-Wextra', '-Werror'],
    ...['-I', mac, PROGRAM, ...sources.map((name) => join(mac, name))],
    ...FRAMEWORKS.flatMap((name) => ['-framework', name]),
    ...['-o', out],
  ]);
  return execFileSync(out, { encoding: 'utf8' }).trim().split('\n');
}

test(
  'an accented letter comes for the one that a held key has written',
  { skip: process.platform !== 'darwin' && 'This needs a Mac' },
  (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'held-keys-'));
    t.after(() => rmSync(dir, { recursive: true }));
    assert.deepEqual(run(dir), [
      'a letter: written "e" for 0, cursor at 1',
      'before the cursor: "e" at 0',
      'another one in its place: written "é" for 1, cursor at 1',
      'the next letter: written "n" for 0, cursor at 1',
      'one to look at in its place: unfinished "ñ" for 1, cursor at 1',
      'that one: unfinished "" for 0, written "ñ" for 0, cursor at 0',
      'a letter, and a key that writes nothing: written "a" for 0, cursor at 0',
      'a letter, and the focus elsewhere: written "b" for 0, cursor at 0',
      'a place that nobody knows: written "c" for 0, cursor at 1',
    ]);
  }
);

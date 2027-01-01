import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const SOURCES = ['signs.m', '../mac/spelling.m', '../mac/swaps.m'].map((path) =>
  fileURLToPath(new URL(path, import.meta.url))
);

test(
  'the system has printed quotes and dashes for those of a keyboard, if somebody wants them',
  { skip: process.platform !== 'darwin' && 'This needs a Mac' },
  (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'signs-'));
    t.after(() => rmSync(dir, { recursive: true }));
    const program = join(dir, 'signs');
    const flags = ['-fobjc-arc', '-Wall', '-Wextra', '-Werror'];
    execFileSync('xcrun', [
      ...['clang', ...flags, ...SOURCES],
      ...['-framework', 'AppKit', '-o', program],
    ]);
    // What stands behind the name of a program counts more than any setting, and nobody else hears of it.
    const ask = (quotes, dashes) =>
      execFileSync(
        program,
        Object.entries({ Quote: quotes, Dash: dashes, Text: 0 }).flatMap(
          ([name, isOn]) => [
            `-WebAutomatic${name}${name === 'Text' ? 'Replacement' : 'Substitution'}Enabled`,
            String(isOn),
          ]
        ),
        { encoding: 'utf8' }
      )
        .trim()
        .split('\n');

    assert.deepEqual(ask(1, 1), [
      'say "yes": 4-5 << 8-9 >>',
      'say "yes" (only words):',
      'né ": 4-5 <<',
      'a--b: 1-3 —',
      'plain:',
    ]);
    assert.deepEqual(ask(0, 1)[0], 'say "yes":');
    assert.deepEqual(ask(0, 1)[3], 'a--b: 1-3 —');
    assert.deepEqual(ask(1, 0)[3], 'a--b:');
  }
);

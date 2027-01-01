import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const skip = process.platform !== 'darwin' && 'This needs a Mac';

/** Builds one of the programs beside this, and gives what runs it with quotes and dashes turned on or off. */
function build(t, name) {
  const dir = mkdtempSync(join(tmpdir(), 'signs-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const sources = [`${name}.m`, '../mac/spelling.m', '../mac/swaps.m'];
  execFileSync('xcrun', [
    ...['clang', '-fobjc-arc', '-Wall', '-Wextra', '-Werror'],
    ...sources.map((path) => fileURLToPath(new URL(path, import.meta.url))),
    ...['-framework', 'AppKit', '-o', join(dir, name)],
  ]);
  // What stands behind the name of a program counts more than any setting, and nobody else hears of it.
  return (quotes, dashes) =>
    execFileSync(
      join(dir, name),
      [
        ...['-WebAutomaticQuoteSubstitutionEnabled', String(quotes)],
        ...['-WebAutomaticDashSubstitutionEnabled', String(dashes)],
        ...['-WebAutomaticTextReplacementEnabled', '0'],
        ...['-AppleLanguages', '(en)'],
      ],
      { encoding: 'utf8' }
    )
      .trim()
      .split('\n');
}

test(
  'the system has printed quotes and dashes for those of a keyboard, if somebody wants them',
  { skip },
  (t) => {
    const ask = build(t, 'signs');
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

test(
  'the panel for them shows what is on, and can turn it on and off',
  { skip },
  (t) => {
    // The system makes what it can't do here grey.
    assert.deepEqual(build(t, 'panel')(1, 0), [
      'opens',
      'Smart Quotes: on',
      'Smart Dashes: off',
      'Text Replacement: off',
      'Smart Links: grey',
    ]);
  }
);

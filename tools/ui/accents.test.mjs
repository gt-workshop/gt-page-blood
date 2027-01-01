import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { linesOf } from './native.mjs';

const PROGRAM = fileURLToPath(new URL('accents.m', import.meta.url));

test(
  'the list of accents for a held key gets the keys that are for it',
  { skip: process.platform !== 'darwin' && 'This needs a Mac' },
  (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'accents-'));
    t.after(() => rmSync(dir, { recursive: true }));
    // Without commands that somebody has given to keys.
    const home = join(dir, 'home');
    mkdirSync(home);
    const held = ['a letter: writes "e",', 'the same one, held:'];
    assert.deepEqual(linesOf(dir, [PROGRAM], home), [
      ...held,
      'an arrow in the list: unfinished "é",',
      'Enter, which takes it: unfinished "", writes "é",',
      'an arrow without a list: the key 0xf703,',
      ...held,
      // The program hears of these too, as a page does in Chromium, but the system does nothing more with them.
      'Enter, which only closes the list: noop: the key 0xd,',
      'Enter once more: the key 0xd,',
      ...held,
      'Escape, which closes the list: noop: the key 0x1b,',
      'an arrow after it: the key 0xf703,',
    ]);
  }
);

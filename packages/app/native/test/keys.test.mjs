import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { linesOf } from '../../../../tools/ui/native.mjs';

const SOURCES = ['keys.m', '../mac/app.m', '../mac/bubble.m'].map((path) =>
  fileURLToPath(new URL(path, import.meta.url))
);

test(
  'another window gets the keys when a panel, its question or the one about the app goes away',
  { skip: process.platform !== 'darwin' && 'This needs a Mac' },
  (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'keys-'));
    t.after(() => rmSync(dir, { recursive: true }));
    assert.deepEqual(linesOf(dir, SOURCES), [
      'a question of a panel goes: the panel',
      'it goes with its panel: the page',
      'a panel goes: the page',
      'about goes: the page',
      'about goes while a panel is open: the panel',
      'about goes, and another window has the keys:',
      'about goes behind another program:',
      'another program’s field has the keys:',
      'the last window goes:',
    ]);
  }
);

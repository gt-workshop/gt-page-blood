import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { linesOf } from '../../../../tools/ui/native.mjs';

const SOURCES = ['menus.m', '../mac/app.m', '../mac/bubble.m'].map((path) =>
  fileURLToPath(new URL(path, import.meta.url))
);

test(
  'the menus can come after the first window, which they know then',
  { skip: process.platform !== 'darwin' && 'This needs a Mac' },
  (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'menus-'));
    t.after(() => rmSync(dir, { recursive: true }));
    assert.deepEqual(linesOf(dir, SOURCES), [
      'with a window:',
      'with the menus: GT Page Window',
      'the Window menu has what is seen: yes, and the other: no',
    ]);
  }
);

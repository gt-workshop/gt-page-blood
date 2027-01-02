import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { linesOf } from '../../../../tools/ui/native.mjs';

const SOURCES = ['bars.m', '../mac/bars.m'].map((path) =>
  fileURLToPath(new URL(path, import.meta.url))
);

test(
  'the first picture has the bars that the last start had',
  { skip: process.platform !== 'darwin' && 'This needs a Mac' },
  (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'bars-'));
    t.after(() => rmSync(dir, { recursive: true }));
    assert.deepEqual(linesOf(dir, SOURCES), [
      '1: pass, with the mouse: stay, later: stay',
      '2: stay, with the mouse: stay, later: stay',
      '3: stay, later: pass',
      '4: pass, later: pass',
    ]);
  }
);

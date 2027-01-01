/** The small window in which a Mac shows the title of a button. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const pathOf = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const MAC = pathOf('../../../packages/app/native/mac');

// A place that stays speaks of a title that is gone, and ends the app once its window changes its size.
test(
  'a Mac keeps no place for a title that has gone',
  { skip: process.platform !== 'darwin' },
  (t) => {
    const folder = mkdtempSync(join(tmpdir(), 'gt-page-hint-'));
    t.after(() => rmSync(folder, { recursive: true }));
    const program = join(folder, 'hint');
    const flags = '-fobjc-arc -Wall -Wextra -Werror -framework AppKit'.split(
      ' '
    );
    const sources = [pathOf('hint.m'), join(MAC, 'hint.m')];
    execFileSync('xcrun', [
      'clang',
      ...flags,
      `-I${MAC}`,
      ...sources,
      `-o${program}`,
    ]);
    const lines = execFileSync(program, { encoding: 'utf8' }).trim();
    const places = lines.split('\n').map((line) => line.split(': '));
    assert.deepEqual(
      places.map(([title]) => title),
      ['Bold', 'Italic', 'nothing', 'Link', 'Image', 'nothing']
    );
    // Only newer systems keep any.
    for (const [title, count] of places)
      assert.ok(Number(count) <= (title === 'nothing' ? 0 : 1), lines);
  }
);

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { uiIn } from './native.mjs';

const skip = process.platform !== 'linux' && 'Only Linux has this `malloc`';

test(
  'what a window took is gone with it where the processor draws',
  { skip },
  (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'spare-'));
    t.after(() => rmSync(dir, { recursive: true }));
    const source = fileURLToPath(new URL('spare.c', import.meta.url));
    const program = join(dir, 'program');
    const warnings = ['-Wall', '-Wextra', '-Werror'];
    const headers = join(uiIn(dir), 'linux');
    execFileSync('clang', [
      ...['-std=gnu23', ...warnings, '-I', headers, source],
      ...['-pthread', '-o', program],
    ]);
    const left = (...words) =>
      Number(execFileSync(program, words, { encoding: 'utf8' }));
    // Each of the forty windows had 12 MB.
    assert.ok(left() < 20, `${left()} MB`);
    // Otherwise there would be nothing to see here.
    assert.ok(left('as it is') > 100);
  }
);

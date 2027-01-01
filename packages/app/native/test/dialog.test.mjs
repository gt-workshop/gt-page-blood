import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const at = (path) => fileURLToPath(new URL(path, import.meta.url));

test(
  'the window hears the desktop while a question of GTK is open',
  {
    skip:
      !(process.platform === 'linux' && process.env.DISPLAY) &&
      'This needs a Linux desktop',
  },
  (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'dialog-'));
    t.after(() => rmSync(dir, { recursive: true }));
    const out = join(dir, 'program');
    execFileSync('clang', [
      ...['-std=gnu23', '-Wall', '-Wextra', '-Werror', '-o', out],
      ...['dialog.c', '../linux/app.c'].map(at),
      '-ldl',
    ]);
    const said = execFileSync(out, { encoding: 'utf8', timeout: 60_000 });
    assert.deepEqual(said.trim().split('\n'), [
      'leave: yes after 5 turns',
      'stay: yes after 5 turns',
      'told: yes after 5 turns',
    ]);
  }
);

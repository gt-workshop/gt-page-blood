import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const at = (path) => fileURLToPath(new URL(path, import.meta.url));

test(
  'the desktop asks first, and the app ends by itself when the system wants that',
  { skip: process.platform !== 'linux' && 'This needs Linux' },
  (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'session-'));
    t.after(() => rmSync(dir, { recursive: true }));
    const out = join(dir, 'program');
    execFileSync('clang', [
      ...['-std=gnu23', '-Wall', '-Wextra', '-Werror', '-o', out],
      ...['session.c', '../linux/session.c'].map(at),
      ...['-ldl', '-lpthread'],
    ]);
    const said = execFileSync('dbus-run-session', ['--', out], {
      encoding: 'utf8',
      timeout: 60_000,
    });
    assert.deepEqual(said.trim().split('\n'), [
      'Inhibit: gt-page, window 7, "Not saved yet", 1',
      'Uninhibit: 42',
      'Inhibit: gt-page, window 7, "Again", 1',
      'the display: there, then gone',
      'once: ends by itself, woken 1 times',
      'twice: ends by itself, woken 1 times',
      'twice: killed by 1',
      'the terminal goes: ends by itself, woken 1 times',
      'with nohup: goes on, woken 0 times',
      'Control-C: ends by itself, woken 1 times',
      'Control-C: killed by 1',
    ]);
  }
);

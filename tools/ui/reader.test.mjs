// Tries gt_page_reader.h of while-busy.patch, with a small desktop that stands in.
import assert from 'node:assert/strict';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { uiIn } from './native.mjs';

const hasWayland =
  process.platform === 'linux' &&
  !spawnSync('pkg-config', ['--exists', 'wayland-client', 'wayland-server'])
    .status;

test(
  'a window whose thread is busy keeps its connection to the desktop',
  { skip: !hasWayland && 'This needs Linux and the headers of Wayland' },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'reader-'));
    t.after(() => rmSync(dir, { recursive: true }));
    const program = join(dir, 'program');
    execFileSync('clang', [
      ...['-std=gnu23', '-Wall', '-Wextra', '-Werror', '-o', program],
      ...['-I', join(uiIn(dir), 'linux')],
      fileURLToPath(new URL('reader.c', import.meta.url)),
      ...['-lwayland-client', '-lwayland-server', '-lpthread'],
    ]);
    const play = async (how) =>
      (await promisify(execFile)(program, [how], { timeout: 30_000 })).stdout;
    const ways = ['with it', 'with it and somebody else', 'without it'];
    assert.deepEqual(await Promise.all(ways.map(play)), [
      'with it: the window is there, and has heard everything\n',
      'with it and somebody else: the window is there, and has heard everything\n',
      "without it: the desktop has ended the connection, and hasn't heard everything\n",
    ]);
  }
);

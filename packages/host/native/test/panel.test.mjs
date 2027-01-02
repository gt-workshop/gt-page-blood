import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const at = (path) => fileURLToPath(new URL(path, import.meta.url));

test(
  "GTK's own panel for files asks what the app wants, and gives what somebody chooses",
  {
    skip:
      !(process.platform === 'linux' && process.env.DISPLAY) &&
      'This needs a Linux desktop',
  },
  (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'panel-'));
    t.after(() => rmSync(dir, { recursive: true }));
    const [out, folder] = [join(dir, 'program'), join(dir, 'files')];
    mkdirSync(folder);
    for (const name of ['notes.md', 'plain.txt', 'film.mp4'])
      writeFileSync(join(folder, name), '');
    execFileSync('clang', [
      ...['-std=gnu23', '-Wall', '-Wextra', '-Werror', '-o', out],
      ...['panel.c', '../linux/chooser.c'].map(at),
      ...['-ldl', '-lpthread'],
    ]);
    const env = { ...process.env, FOLDER: folder };
    const said = execFileSync(out, { encoding: 'utf8', env, timeout: 60_000 });
    assert.deepEqual(said.trim().split('\n'), [
      'Cancel, begins in another one, shows Custom Files All Files',
      '-> nothing',
      'Open notes.md, begins in the folder, shows Documents',
      '-> /notes.md',
      'Open them all, begins in the folder, shows everything',
      '-> /film.mp4',
      '-> /notes.md',
      '-> /plain.txt',
      'Cancel again, begins in the folder, shows Custom Files All Files',
      '-> nothing',
      'Save, begins in the folder, shows everything, calls it new.md',
      '-> /new.md',
      'Open for nobody, begins in the folder, shows everything',
      '-> nothing',
    ]);
  }
);

// Starts a small program again and again, and looks at what shared/start.c knows of the start before.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
import { fileURLToPath } from 'node:url';

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
const isWindows = process.platform === 'win32';

const dir = mkdtempSync(join(tmpdir(), 'start-'));
after(() => rmSync(dir, { recursive: true }));
const program = join(dir, 'program.exe');
execFileSync('clang', [
  ...['-Wall', '-Wextra', '-Werror', '-O2', '-o', program],
  ...['start.c', '../shared/start.c'].map(at),
]);

/** Starts it, and gives what it says of the start before. */
function start(file, end) {
  const ended = spawnSync(program, [file, end], { encoding: 'utf8' });
  if (end === 'signal') assert.equal(ended.signal, 'SIGTERM');
  else assert.equal(ended.status, end.includes('mistake') ? 101 : 0);
  return ended.stdout.trim();
}

test('only a mistake at the start is there for the next one', () => {
  const file = join(dir, 'starting');
  assert.equal(start(file, 'quit'), 'as always');
  assert.equal(start(file, 'mistake'), 'as always');
  assert.equal(start(file, 'mistake'), 'after a mistake');
  assert.equal(start(file, 'quit'), 'after a mistake');
  assert.equal(start(file, 'late mistake'), 'as always');
  assert.equal(start(file, 'mistake'), 'as always');
  // Windows has no signal that could end a program.
  if (!isWindows) assert.equal(start(file, 'signal'), 'after a mistake');
  else assert.equal(start(file, 'quit'), 'after a mistake');
  assert.equal(start(file, 'quit'), 'as always');
  assert.ok(!existsSync(file));
});

test('the program starts where no file can be', () => {
  const file = join(dir, 'nowhere', 'starting');
  assert.equal(start(file, 'mistake'), 'as always');
  assert.equal(start(file, 'mistake'), 'as always');
});

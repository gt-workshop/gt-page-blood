// Lets a small program end as the app does with a mistake in it, and looks at what shared/errors.c keeps of that.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  closeSync,
  existsSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
import { fileURLToPath } from 'node:url';

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
const isWindows = process.platform === 'win32';

const dir = mkdtempSync(join(tmpdir(), 'errors-'));
after(() => rmSync(dir, { recursive: true }));
const program = join(dir, 'program.exe');
execFileSync('clang', [
  ...['-Wall', '-Wextra', '-Werror', '-O2', '-o', program],
  ...['errors.c', '../shared/errors.c'].map(at),
  // As the app, it has a window instead of a console.
  ...(isWindows ? ['-Wl,/SUBSYSTEM:WINDOWS', '-Wl,/ENTRY:mainCRTStartup'] : []),
]);

/** An empty folder, and the file that the program makes there. */
function make() {
  const folder = mkdtempSync(join(dir, 'start-'));
  return { folder, file: join(folder, 'Wörter.txt') };
}
/** Starts it until its mistake, with so many lines before that. Gives what it has said to whoever listens at `out`. */
function run(folder, name, lines = 0, out = 'ignore') {
  const args = [folder, `start ${name}\n`, `${lines}`, `mistake ${name}\n`];
  const stdio = ['ignore', 'ignore', out];
  const ended = spawnSync(program, args, { stdio, encoding: 'utf8' });
  assert.equal(ended.status, 101);
  return ended.stderr;
}
const read = (file) => readFileSync(file, 'utf8');
/** What the C library of Windows writes for somebody else ends its lines in another way. */
const plain = (text) => text.replaceAll('\r\n', '\n');

test('each start adds what it has said until its end', () => {
  const { folder, file } = make();
  run(folder, 'one', 2);
  run(folder, 'two');
  assert.equal(
    read(file),
    'start one\nframe 0\nframe 1\nmistake one\nstart two\nmistake two\n'
  );
  // Nobody but the person can read it.
  if (!isWindows) assert.equal(statSync(file).mode & 0o777, 0o600);
});

test('what says the same thing for each frame doesn’t fill the disk', () => {
  const { folder, file } = make();
  run(folder, 'one');
  run(folder, 'two', 50_000);
  const said = read(file);
  assert.ok(said.length < 70_000, `${said.length} bytes`);
  assert.match(
    said,
    /^start one\nmistake one\nstart two\n(frame \d+\n)+mistake two\n$/
  );
});

test('a file that has become too large only keeps its end', () => {
  const { folder, file } = make();
  writeFileSync(file, `${'frame\n'.repeat(20_000)}mistake one\n`);
  run(folder, 'two');
  const said = read(file);
  assert.ok(said.length < 17_000, `${said.length} bytes`);
  assert.match(said, /frame\nmistake one\nstart two\nmistake two\n$/);
});

test('whoever reads what it says gets that, and nothing else changes', () => {
  const { folder, file } = make();
  assert.equal(plain(run(folder, 'one', 1, 'pipe')), 'frame 0\nmistake one\n');
  const own = join(folder, 'own.txt');
  const out = openSync(own, 'w');
  run(folder, 'two', 1, out);
  closeSync(out);
  assert.equal(plain(read(own)), 'frame 0\nmistake two\n');
  assert.ok(!existsSync(file));
});

test('the program goes on where no file can be', () => {
  run(join(dir, 'nowhere'), 'one', 1);
});

test(
  'after a click Windows gives it nothing to write to, and the file has all of it',
  { skip: !isWindows && 'This needs Windows' },
  () => {
    const { folder, file } = make();
    const args = `"${folder}" "start one\n" 2 "mistake one\n"`;
    const command = `Start-Process -Wait '${program}' '${args}'`;
    execFileSync('powershell', ['-NoProfile', '-Command', command]);
    assert.equal(read(file), 'start one\nframe 0\nframe 1\nmistake one\n');
  }
);

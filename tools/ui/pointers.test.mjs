import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { layOut } from './ui.mjs';

/** A file with pointers, as `Xcursor` has it: each is a picture with the size that it is for, and the pixel that points. */
function pointerFile(pictures) {
  const IMAGE = 0xfffd0002;
  let at = 16 + 12 * pictures.length;
  const contents = [];
  const chunks = pictures.map(({ size, width, height, x, y }) => {
    contents.push(IMAGE, size, at);
    at += 36 + width * height * 4;
    return [36, IMAGE, size, 1, width, height, x, y, 0].concat(
      Array(width * height).fill(0xff000000)
    );
  });
  const numbers = [16, 0x10000, pictures.length, ...contents, ...chunks.flat()];
  return Buffer.concat([
    Buffer.from('Xcur'),
    Buffer.from(Uint32Array.from(numbers).buffer),
  ]);
}

test('a desktop that has no pointers of its own gets those of the theme', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'pointers-'));
  t.after(() => rmSync(dir, { recursive: true }));
  layOut(join(dir, 'ui'));
  const themes = join(dir, 'themes');
  const put = (path, content) => {
    mkdirSync(dirname(join(themes, path)), { recursive: true });
    writeFileSync(join(themes, path), content);
  };
  put('Own/index.theme', '[Icon Theme]\nInherits = Other\n');
  put(
    'Own/cursors/pointer',
    pointerFile([
      { size: 24, width: 24, height: 24, x: 5, y: 1 },
      { size: 48, width: 47, height: 45, x: 11, y: 2 },
    ])
  );
  put(
    'Other/cursors/left_ptr',
    pointerFile([{ size: 24, width: 23, height: 21, x: 3, y: 2 }])
  );
  const source = fileURLToPath(new URL('pointers.c', import.meta.url));
  const program = join(dir, 'program');
  const warnings = ['-Wall', '-Wextra', '-Werror'];
  const headers = join(dir, 'ui/ui/linux');
  execFileSync('clang', [
    ...['-std=c23', ...warnings, '-I', headers, source],
    ...['-lm', '-o', program],
  ]);
  const env = { XCURSOR_PATH: themes };
  const text = execFileSync(program, { encoding: 'utf8', env });
  assert.deepEqual(text.trim().split('\n'), [
    "without a theme: can't point",
    'without a theme: none',
    'with one: can point',
    'a hand at 100 %: 24x24 pixels, 1 for a point, and it points with 5,1',
    'a hand at 125 %: 48x46 pixels, 2 for a point, and it points with 5,1',
    'the same again: 48x46 pixels, 2 for a point, and it points with 5,1',
    'made again: 0',
    'the theme that it goes on with, without a large one: 23x21 pixels, 1 for a point, and it points with 3,2',
    'what no theme has is the arrow: 23x21 pixels, 1 for a point, and it points with 3,2',
    'somebody wants them large: 47x45 pixels, 1 for a point, and it points with 11,2',
    'but not for this program: 24x24 pixels, 1 for a point, and it points with 5,1',
    'left over: 0, and wrong: nothing',
  ]);
});

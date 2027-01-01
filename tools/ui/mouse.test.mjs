import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { linesOf } from './native.mjs';

const PROGRAM = fileURLToPath(new URL('mouse.m', import.meta.url));

test(
  'a window hears of the mouse what one of a browser does, in front and in the background',
  { skip: process.platform !== 'darwin' && 'This needs a Mac' },
  (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'mouse-'));
    t.after(() => rmSync(dir, { recursive: true }));
    assert.deepEqual(linesOf(dir, [PROGRAM]), [
      'over the window: at 10,10',
      'there without its name: at 20,15',
      'over what lies on it:',
      'beside it:',
      'a click: down 1 times at 50,20 up',
      'the second of two: down 2 times at 50,20 up',
      'the wheel: at 40,30 turned -8',
      'over a window in the background: gone',
      'the wheel there: at 40,30 turned -8 gone',
      'the first click:',
      'one for menus: down for menus 1 times at 50,20 up for menus',
      'the next click: down 2 times at 50,20 up',
      'a letter: hidden',
      'with Option: hidden',
      'with Command:',
      'where nobody can write:',
    ]);
  }
);

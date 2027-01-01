import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { linesOf } from './native.mjs';

const PROGRAM = fileURLToPath(new URL('own-keys.m', import.meta.url));

/** What somebody can write into their own file: `~` is Option, `^` is Control and `$` is Shift. */
const OWN = String.raw`{
  "\UF729" = "moveToBeginningOfLine:";
  "$\UF729" = "moveToBeginningOfLineAndModifySelection:";
  "~f" = "moveWordForward:";
  "~l" = ("insertText:", "λ");
  "~c" = "capitalizeWord:";
  "~g" = ("moveForward:", "insertText:", "λ");
  "~b" = ("insertText:", "()", "moveBackward:");
  "~o" = ("moveForward:", "insertText:", "()");
  "^k" = "noop:";
  "^d" = ("moveToBeginningOfParagraph:", "deleteToEndOfParagraph:");
  "^x" = { "k" = "deleteToEndOfLine:"; };
}`;

test(
  'the commands that somebody has given keys come with these',
  { skip: process.platform !== 'darwin' && 'This needs a Mac' },
  (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'own-keys-'));
    t.after(() => rmSync(dir, { recursive: true }));
    const home = join(dir, 'home');
    mkdirSync(join(home, 'Library/KeyBindings'), { recursive: true });
    writeFileSync(
      join(home, 'Library/KeyBindings/DefaultKeyBinding.dict'),
      OWN
    );
    assert.deepEqual(linesOf(dir, [PROGRAM], home), [
      'a letter: writes "j"',
      'Home: moveToBeginningOfLine:, the key 0xf729 with 0',
      'Shift with Home: moveToBeginningOfLineAndModifySelection:, the key 0xf729 with 2',
      'End: scrollToEndOfDocument:, the key 0xf72b with 0',
      'Option with f: moveWordForward:, the letter ƒ',
      'Option with l: writes "λ"',
      'Option with k: writes "˚"',
      // One that nobody knows, so that the letter is written.
      'Option with c: capitalizeWord:, the letter ç',
      // Chromium leaves out a single letter behind a command, and writes a longer text before all of them.
      'Option with g: moveForward:, the letter ©',
      'Option with b: writes "()" moveBackward:, the letter ∫',
      'Option with o: writes "()" moveForward:, the letter ø',
      'Control with k: noop:, the key 0x6b with 8',
      'Control with d: moveToBeginningOfParagraph:deleteToEndOfParagraph:, the key 0x64 with 8',
      'Control with Option and a: nothing, the key 0x61 with 12',
      'Control with x: nothing, the key 0x78 with 8',
      'then k: deleteToEndOfLine:, the letter k',
      'Enter: insertNewline:, the key 0xd with 0',
      'Home where nobody can write:, the key 0xf729 with 0',
    ]);
  }
);

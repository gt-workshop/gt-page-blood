import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { release, tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { linesOf } from '../../../../tools/ui/native.mjs';

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
const SOURCES = [
  'services.m',
  ...['app', 'bubble', 'services', 'speech'].map((name) => `../mac/${name}.m`),
];

// The first versions of macOS 14 have another voice here, which the program can't keep quiet.
const [darwin, minor] = release().split('.').map(Number);
const why =
  (process.platform !== 'darwin' && 'This needs a Mac') ||
  (darwin === 23 && minor < 4 && 'This would read aloud');

test(
  'other programs get what is selected, and words are looked up and read aloud',
  { skip: why },
  (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'services-'));
    t.after(() => rmSync(dir, { recursive: true }));
    assert.deepEqual(linesOf(dir, SOURCES.map(at)), [
      'seen: no, hears first: yes',
      'nothing: wants no, gives no, changes no',
      'a cursor: wants no, gives yes, changes no',
      'a text to read: wants yes, gives no, changes no',
      'a text to change: wants yes, gives yes, changes yes',
      'gets it: yes, asked 1 times, "selected wörds"',
      'gets it from a menu: yes, asked 1 times, "selected wörds"',
      'wants it as HTML: no, asked 0 times, ""',
      'comes at a bad time: no, asked 0 times, ""',
      'one text: yes, "wörds", -1 left',
      'two texts: yes, "one',
      'two", -1 left',
      'an empty one: yes, "", -1 left',
      'none: no, "", -1 left',
      'three fingers: 30,20',
      'a deep press: 41,30',
      'a deep press that means nothing:',
      'looks up: "wörd" of 17 points at 30,20, as the system writes',
      'reads aloud: "Aloud"',
      'stops',
      'closed: -1',
    ]);
  }
);

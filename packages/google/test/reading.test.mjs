// Reading Google's documents, against the original.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readGoogleDocument } from '../../../apps/page/src/library/googleRead.ts';
import { natively, ours, runs } from './ours.mjs';
import { randomSource } from './source.mjs';

/** The original's document without what nothing uses. */
function original(source) {
  let doc;
  try {
    doc = readGoogleDocument(source);
  } catch {
    return 'Trouble.InvalidDocument';
  }
  for (const tab of doc.tabs)
    for (const at of tab.paragraphs) {
      delete at.listId;
      delete at.nestingLevel;
    }
  return JSON.parse(JSON.stringify(doc));
}
const read = (build, source) => {
  const answer = build.read(JSON.stringify(source));
  return answer.startsWith('{') ? JSON.parse(answer) : answer;
};

let readable = 0;
runs(
  'random documents are read as the original reads them',
  2000,
  (build, c) => {
    const source = randomSource(c);
    const expected = original(source);
    if (typeof expected !== 'string') readable += 1;
    // A comment can start in the middle of a character. Text that is kept in bytes has no halves, so it stays whole there.
    if (build === ours.checked && /\\ud[89a-f]/.test(JSON.stringify(expected)))
      return;
    assert.deepEqual(read(build, source), expected);
  }
);
test('most of the random documents can be read', () =>
  assert.ok(readable > 1000, `only ${readable}`));
natively();

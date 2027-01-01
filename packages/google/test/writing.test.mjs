// The changes that are sent to Google: the same as the original's, and right.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readGoogleDocument } from '../../../apps/page/src/library/googleRead.ts';
import { googleBatch } from '../../../apps/page/src/library/googleWrite.ts';
import { schema } from '../../doc/test/original.mjs';
import { Docs, linesOf } from './docs.mjs';
import { randomEdits } from './edits.mjs';
import { natively, runs } from './ours.mjs';
import { randomSource } from './source.mjs';

const read = (source) => readGoogleDocument(source).tabs[0];
function original(tab, next) {
  try {
    return JSON.parse(JSON.stringify(googleBatch(tab, next)));
  } catch {
    return undefined;
  }
}
const ours = (build, source, next) => {
  const answer = build.write(JSON.stringify(source), JSON.stringify(next));
  return answer ? JSON.parse(answer) : undefined;
};

let written = 0;
runs(
  'random edits make the same changes, and Google’s document becomes what the editor shows',
  3000,
  (build, c) => {
    const docs = new Docs(c);
    const source = docs.get();
    const tab = read(source);
    const next = randomEdits(c, schema.nodeFromJSON(tab.content));
    const expected = original(tab, next.toJSON());
    const result = ours(build, source, next.toJSON());
    assert.deepEqual(result, expected);
    if (!result) return;
    written += 1;
    docs.update(result.requests);
    const after = schema.nodeFromJSON(read(docs.get()).content);
    assert.deepEqual(
      linesOf(after, result.inline),
      linesOf(next, result.inline)
    );
  }
);
test('most of the random edits can be made', () =>
  assert.ok(written > 1500, `only ${written}`));

runs(
  'strange documents are left alone as the original leaves them',
  1000,
  (build, c) => {
    const source = randomSource(c);
    let tab;
    try {
      tab = read(source);
    } catch {
      return;
    }
    const next = randomEdits(c, schema.nodeFromJSON(tab.content)).toJSON();
    if (/\\ud[89a-f]/.test(JSON.stringify([tab.content, next]))) return;
    assert.deepEqual(ours(build, source, next), original(tab, next));
  }
);
natively();

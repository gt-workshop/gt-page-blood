// Putting together what two people wrote at the same time, against the original.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mergeGoogleContent } from '../../../apps/page/src/library/googleMerge.ts';
import { readGoogleDocument } from '../../../apps/page/src/library/googleRead.ts';
import { randomDocument } from '../../doc/test/random.mjs';
import { schema } from '../../doc/test/original.mjs';
import { Docs } from './docs.mjs';
import { randomEdits, TYPING } from './edits.mjs';
import { natively, runs } from './ours.mjs';

const count = { both: 0, google: 0, neither: 0 };
function compare(build, base, ours, theirs, before, uncertain) {
  const [a, b, c] = [base, ours, theirs].map((node) => node.toJSON());
  const expected = mergeGoogleContent(a, b, c, uncertain, before?.toJSON());
  const answer = build.merge(
    ...[a, b, c].map((node) => JSON.stringify(node)),
    before ? JSON.stringify(before.toJSON()) : '',
    uncertain
  );
  const result = answer.startsWith('{')
    ? JSON.parse(answer)
    : answer || undefined;
  assert.deepEqual(result, expected && JSON.parse(JSON.stringify(expected)));
  count[expected === 'target' ? 'google' : expected ? 'both' : 'neither'] += 1;
}

runs('people who write in the same document', 3000, (build, c) => {
  const source = new Docs(c, { odd: 0.01, blocks: c.pick([0, 0, 0, 3]) }).get();
  const before = schema.nodeFromJSON(
    readGoogleDocument(source).tabs[0].content
  );
  // Most of the time nobody does more than writing.
  const edits = () => ({ odd: 0, kinds: c.is(0.8) ? TYPING : undefined });
  const base = c.is(0.5) ? randomEdits(c, before, edits()) : before;
  const [ours, theirs] = [
    randomEdits(c, base, edits()),
    randomEdits(c, base, edits()),
  ];
  compare(build, base, ours, theirs, c.is(0.5) ? before : undefined, c.is(0.1));
});
runs('people who write in any document', 1000, (build, c) => {
  const base = randomDocument(c);
  compare(
    build,
    base,
    randomEdits(c, base),
    randomEdits(c, base),
    c.is(0.3) ? randomEdits(c, base) : undefined,
    c.is(0.1)
  );
});
test('the random versions end in every possible way', () =>
  assert.ok(
    count.both > 1000 && count.google > 100 && count.neither > 100,
    JSON.stringify(count)
  ));
natively();

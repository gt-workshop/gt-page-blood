// Where comments go in a document, against the original.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import * as linked from '../../../apps/page/src/editor/linked.ts';
import { googleCommentRange } from '../../../apps/page/src/library/googleRange.ts';
import { readGoogleDocument } from '../../../apps/page/src/library/googleRead.ts';
import { randomRange } from '../../doc/test/random.mjs';
import { schema } from '../../doc/test/original.mjs';
import { Docs } from './docs.mjs';
import { natively, runs } from './ours.mjs';
import { randomSource } from './source.mjs';

const { EditorState } = createRequire(
  new URL('../../../apps/page/package.json', import.meta.url)
)('prosemirror-state');
const count = { ranges: 0, nowhere: 0, tabs: 0, places: 0 };

/**
 * A document as Google gives it, and as the original reads it. The original cuts a character in two where a comment starts
 * inside of it, which only works in JavaScript.
 */
function some(c) {
  for (;;) {
    const source = c.is(0.5)
      ? new Docs(c, { odd: 0.2, blocks: c.pick([0, 3, 6]) }).get()
      : randomSource(c);
    try {
      const { tabs } = readGoogleDocument(source);
      if (!JSON.stringify(tabs).includes('\\ud')) return { source, tabs };
    } catch {
      // It can't be read.
    }
  }
}
const selectionIn = (c, doc) => {
  const [from, to] = randomRange(c, doc);
  return { from, to };
};

runs('a selection goes to the same range', 3000, (build, c) => {
  const { source, tabs } = some(c);
  const at = c.below(tabs.length);
  const doc = schema.nodeFromJSON(tabs[at].content);
  const { from, to } = selectionIn(c, doc);
  const now = linked.commentSelection({ doc, selection: { from, to } });
  const quote = c.is(0.1) ? c.pick(['a', ' ', 'word', '\n']) : '';
  const wanted = quote ? { quote, from, to } : now;
  const answer = build.select(JSON.stringify(source), at, from, to, quote);
  if (!wanted) return assert.equal(answer, '');
  const range = googleCommentRange(tabs[at], wanted);
  count[range ? 'ranges' : 'nowhere'] += 1;
  assert.deepEqual(JSON.parse(answer), {
    quote: wanted.quote,
    ...(range && { range }),
  });
});

/** Where the original shows quotes in a tab. */
function highlights(content, quotes) {
  const state = EditorState.create({
    doc: schema.nodeFromJSON(content),
    plugins: [linked.commentHighlights()],
  });
  const marks = linked.commentQuotes
    .getState(state.apply(state.tr.setMeta(linked.commentQuotes, quotes)))
    .marks.find();
  return marks
    .map((m) => `${m.type.attrs['data-comment']} ${m.from} ${m.to}`)
    .sort();
}
runs('quotes are found in the same places', 1500, (build, c) => {
  const { source, tabs } = some(c);
  const known = [
    ...JSON.stringify(tabs).matchAll(
      /"google_comment","attrs":\{"id":"([^"]*)"/g
    ),
  ].map((m) => m[1]);
  const threads = Array.from({ length: c.below(6) }, (_, i) => {
    const doc = schema.nodeFromJSON(c.pick(tabs).content);
    const { quote } = linked.commentSelection({
      doc,
      selection: selectionIn(c, doc),
    }) ?? { quote: c.pick(['a', 'ab', '', 'word', 'x']) };
    return {
      id: known.length && c.is(0.3) ? c.pick(known) : `t${i}`,
      quote: c.is(0.3) ? quote.slice(0, 1 + c.below(3)) : quote,
      resolved: c.is(0.1),
    };
  }).filter((t) => t.quote.isWellFormed());
  const answer = JSON.parse(
    build.findQuotes(JSON.stringify(source), JSON.stringify(threads))
  );
  const targets = linked.commentTargets(tabs, threads);
  assert.deepEqual(
    answer.tabs.sort(),
    [...targets].map(([id, tab]) => `${id} ${tab}`).sort()
  );
  const places = tabs.map((t) => highlights(t.content, threads));
  assert.deepEqual(
    answer.places.map((list) => list.sort()),
    places
  );
  count.tabs += targets.size;
  count.places += places.flat().length;
});
test('the random selections and quotes end in every possible way', () =>
  assert.ok(
    count.ranges > 200 &&
      count.nowhere > 200 &&
      count.tabs > 300 &&
      count.places > 300,
    JSON.stringify(count)
  ));
natively();

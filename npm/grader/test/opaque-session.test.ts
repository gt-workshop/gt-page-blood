import assert from 'node:assert/strict';
import test from 'node:test';
import {
  Grader as CoreGrader,
  defineSegmenter,
  type TextRange,
} from '@gt-grader/core';
import { enUS } from '@gt-grader/en-us';
import { Grader, grade } from 'gt-grader';
import { defaultPlugins, definePlugin, passages } from 'gt-grader/plugins';
import { native } from './native.ts';

const whole = definePlugin<{ unit: null }>()({
  name: 'whole',
  mode: 'sync',
  scope: passages({ minWords: 8, targetWords: 30 }),
  run: ({ range }) => [{ type: 'unit', range }],
});
const lines = definePlugin<{ mark: null }>()({
  name: 'lines',
  mode: 'sync',
  scope: 'paragraph',
  run: ({ text }) =>
    Array.from(text.matchAll(/[a!]/g), ({ index }) => ({
      type: 'mark' as const,
      range: { start: index, end: index + 1 },
    })),
});
// Numbers are not words here, so some opaque ranges sit between sentences.
const sparse = defineSegmenter(function* (text) {
  for (const line of text.matchAll(/[^\r\n\v\f\u0085\u2028\u2029]+/gu)) {
    const words = Array.from(line[0].matchAll(/[a-z]+/g), (match) => ({
      start: line.index + match.index,
      end: line.index + match.index + match[0].length,
    }));
    if (words.length)
      yield { start: line.index, end: line.index + line[0].length, words };
  }
});
const graders = {
  bundled: new Grader(),
  plugins: new Grader({ plugins: [...defaultPlugins, lines] }),
  passages: new Grader({ plugins: [...defaultPlugins, whole] }),
  native: new Grader({ segmenter: native }),
  core: new CoreGrader({ languages: [enUS] }),
  sparse: new Grader({ segmenter: sparse, plugins: [whole] }),
  document: new Grader({
    scoring: { document: ({ issues }) => Math.min(18, 1 + issues.length) },
  }),
};

// A small seeded generator keeps any failure reproducible.
function random(seed: number) {
  return (limit: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 2 ** 32) * limit);
  };
}
const pieces = [
  'We waited. ',
  'It was quickly reviewed by `foo.bar()`. ',
  'Call `a. B! c`. Then utilize `utilize` again. ',
  'Dr. `x` said the boat came home. ',
  '`really.long.name.that.goes.on.and.on.for.more.than.sixty.four.characters` works. ',
  '“Ready?” `Ada` said quietly. ',
  'e.g. ',
  '\n',
  '\r\n',
  '`one\ntwo`',
  '`space `Then we left. ',
  '`a``b`',
  '🙂',
  '`🌲` ',
  'a',
  '.',
  ' ',
  '',
];
function read(source: string) {
  const opaque: TextRange[] = [];
  let text = '';
  for (const [i, part] of source.split('`').entries()) {
    const start = text.length;
    text += part;
    if (i % 2 && part) opaque.push({ start, end: text.length });
  }
  return { text, opaque };
}
function boundary(text: string, offset: number) {
  return (text.codePointAt(offset - 1) ?? 0) > 0xffff ? offset - 1 : offset;
}

const rounds = 12;
for (const [name, grader] of Object.entries(graders)) {
  test(`random edits match a fresh grade with opaque ranges (${name})`, () => {
    for (let seed = 1; seed <= rounds; seed++) {
      const next = random(seed);
      const some = (count: number) =>
        read(
          Array.from({ length: count }, () => pieces[next(pieces.length)]).join(
            ''
          )
        );
      const session = grader.createSession();
      let { text, opaque } = some(next(2) ? 200 : 20);
      let state = session.update(text, { opaque });
      for (let step = 0; step < 25; step++) {
        assert.deepEqual(
          state.result,
          grader.grade(text, { opaque }),
          `seed ${seed}, step ${step}`
        );
        const from = boundary(text, next(text.length + 1));
        const to = boundary(
          text,
          Math.min(text.length, from + next(next(4) ? 12 : 400))
        );
        const added = some(next(4));
        // Mark or clear existing text without changing it.
        if (!next(3)) {
          added.text = text.slice(from, Math.max(from, to));
          added.opaque =
            next(2) && added.text ? [{ start: 0, end: added.text.length }] : [];
        }
        const end = Math.max(from, to);
        const shift = from + added.text.length - end;
        opaque = [
          ...opaque
            .filter((r) => r.start < from)
            .map((r) => ({ start: r.start, end: Math.min(r.end, from) })),
          ...added.opaque.map((r) => ({
            start: r.start + from,
            end: r.end + from,
          })),
          ...opaque
            .filter((r) => r.end > end)
            .map((r) => ({
              start: Math.max(r.start, end) + shift,
              end: r.end + shift,
            })),
        ];
        text = text.slice(0, from) + added.text + text.slice(end);
        state = next(3)
          ? session.apply({
              from,
              to: end,
              insert: added.text,
              opaque: added.opaque,
            })
          : session.update(text, { opaque });
      }
      session.dispose();
    }
  });
}

test('a long range does not count as lookahead for the splitter', () => {
  // A # within 40 characters after a full stop keeps the sentence going.
  const segmenter = defineSegmenter(
    function* (text) {
      let start = 0;
      for (const { index } of text.matchAll(/\. (?![^#]{0,39}#)|$/g)) {
        const end = Math.min(text.length, index + 1);
        const words = Array.from(
          text.slice(start, end).matchAll(/[a-z]+/gi),
          (match) => ({
            start: start + match.index,
            end: start + match.index + match[0].length,
          })
        );
        if (words.length) yield { start, end, words };
        start = end + 1;
      }
    },
    { words: 0, codeUnits: 40 }
  );
  const grader = new Grader({ segmenter, plugins: [] });
  const code = 'x'.repeat(500);
  const before = 'word '.repeat(90) + 'end. ';
  // Every possible cut near the ranges is only a few visible characters
  // from the text that decides it.
  const text = `${before}${code}. ${code}. ${code}. ${'more '.repeat(200)}`;
  const opaque = [0, 1, 2].map((i) => {
    const start = before.length + i * (code.length + 2);
    return { start, end: start + code.length };
  });
  const session = grader.createSession();
  session.update(text, { opaque });
  const from = opaque[2]!.end + 2;
  const { result } = session.apply({ from, to: from, insert: '#' });
  const edited = text.slice(0, from) + '#' + text.slice(from);
  assert.deepEqual(result, grader.grade(edited, { opaque }));
});

test('a long line is never cut at a space inside a range', () => {
  // Each sentence starts right after a range that ends in a space.
  const segmenter = defineSegmenter(
    function* (text) {
      for (const { index, 0: line } of text.matchAll(/T[^T]*/g))
        yield {
          start: index,
          end: index + line.length,
          words: Array.from(line.matchAll(/[a-z]+/gi), (match) => ({
            start: index + match.index,
            end: index + match.index + match[0].length,
          })),
        };
    },
    { words: 0, codeUnits: 0 }
  );
  const grader = new Grader({ segmenter, plugins: [] });
  const line = 'The boat came home and code ';
  const text = line.repeat(60);
  const opaque = Array.from({ length: 60 }, (_, i) => ({
    start: (i + 1) * line.length - 5,
    end: (i + 1) * line.length,
  }));
  assert.equal(grader.grade(text, { opaque }).counts.words, 6 * 60);
  // Typing in any sentence regrades its block with the ranges it kept.
  for (let i = 0; i < 60; i++) {
    const session = grader.createSession();
    session.update(text, { opaque });
    const from = i * line.length + 3;
    const { result } = session.apply({ from, to: from, insert: ' old' });
    const moved = opaque.map(({ start, end }) =>
      start < from ? { start, end } : { start: start + 4, end: end + 4 }
    );
    const edited = text.slice(0, from) + ' old' + text.slice(from);
    assert.deepEqual(result, grader.grade(edited, { opaque: moved }));
  }
});

test('text that replaces the end of a range and the next line is not opaque', () => {
  const session = new Grader().createSession();
  const text = 'We abcdef left.\nGo on now.';
  session.update(text, { opaque: [{ start: 3, end: 9 }] });
  const to = text.indexOf(' on');
  const { result } = session.apply({ from: 5, to, insert: ' utilize it' });
  assert.deepEqual(
    result,
    grade('We ab utilize it on now.', { opaque: [{ start: 3, end: 5 }] })
  );
  assert.equal(result.issues.length, 1);
});

test('text typed inside a range joins it, and text at its edges does not', () => {
  const session = new Grader().createSession();
  const text = 'We call it name here.';
  const words = (from: number, insert: string, to = from) => {
    session.update(text, { opaque: [{ start: 11, end: 15 }] });
    return session.apply({ from, to, insert }).result.counts.words;
  };
  assert.equal(words(13, ' and more '), 5);
  assert.equal(words(15, ' and more'), 7);
  assert.equal(words(11, 'and more '), 7);
  // Replacing the whole range clears it.
  assert.equal(words(11, 'a b', 15), 6);
  // An explicit list describes the new text exactly.
  session.update(text, { opaque: [{ start: 11, end: 15 }] });
  const { result } = session.apply({
    from: 13,
    to: 13,
    insert: ' and more ',
    opaque: [],
  });
  assert.equal(result.counts.words, 8);
});

test('a session can start with an edit or a flush', async () => {
  const insert = 'We utilize `utilize`.'.replaceAll('`', '');
  const opaque = [{ start: 11, end: 18 }];
  const grader = new Grader();
  const marked = grader.createSession();
  assert.deepEqual(
    marked.apply({ from: 0, to: 0, insert, opaque }).result,
    grade(insert, { opaque })
  );
  const plain = grader.createSession();
  assert.deepEqual(
    plain.apply({ from: 0, to: 0, insert }).result,
    grade(insert)
  );
  const empty = grader.createSession();
  assert.deepEqual((await empty.flush()).result, grade(''));
  // Later edits build on the empty document from flush.
  assert.deepEqual(
    empty.apply({ from: 0, to: 0, insert, opaque }).result,
    grade(insert, { opaque })
  );
});

test('each update replaces the ranges, and a disposed session rejects them', () => {
  const session = new Grader().createSession();
  const text = 'We utilize it.';
  const opaque = [{ start: 3, end: 10 }];
  assert.deepEqual(session.update(text, { opaque }).result.issues, []);
  assert.equal(session.update(text, { opaque: [] }).result.issues.length, 1);
  // The caller can reuse its array without changing the session.
  const reused = [{ start: 3, end: 10 }];
  session.update(text, { opaque: reused });
  reused[0]!.end = 4;
  reused.length = 0;
  assert.deepEqual(
    session.apply({ from: 0, to: 2, insert: 'They' }).result.issues,
    []
  );
  session.dispose();
  assert.throws(() => session.update(text, { opaque }), Error);
});

test('marking a word as code updates findings without changing the text', () => {
  const text = 'We utilize it.\nThey left.';
  const session = new Grader().createSession();
  assert.equal(session.update(text).result.issues.length, 1);
  const opaque = [{ start: 3, end: 10 }];
  assert.deepEqual(session.update(text, { opaque }).result.issues, []);
  assert.equal(session.update(text).result.issues.length, 1);
  assert.deepEqual(
    session.apply({
      from: 3,
      to: 10,
      insert: 'utilize',
      opaque: [{ start: 0, end: 7 }],
    }).result,
    grade(text, { opaque })
  );
});

test('an invalid range leaves the session unchanged', () => {
  const session = new Grader().createSession();
  const { revision } = session.update('We left.');
  const opaque = [{ start: 0, end: 99 }];
  assert.throws(() => session.update('We left.', { opaque }), RangeError);
  assert.throws(
    () => session.apply({ from: 0, to: 0, insert: 'So ', opaque }),
    RangeError
  );
  const { result, revision: after } = session.apply({
    from: 0,
    to: 0,
    insert: '',
  });
  assert.equal(after, revision + 1);
  assert.deepEqual(result, grade('We left.'));
});

test('an edit reuses async results for unchanged opaque text', async () => {
  const seen: string[] = [];
  const review = definePlugin<{ hit: null }>()({
    name: 'review',
    mode: 'async',
    scope: 'sentence',
    async run({ text }) {
      seen.push(text);
      return [];
    },
  });
  const session = new Grader({ plugins: [review] }).createSession();
  session.update('Use it now.\nThey left.', {
    opaque: [{ start: 4, end: 6 }],
  });
  await session.flush();
  session.apply({ from: 0, to: 0, insert: 'So.\n' });
  await session.flush();
  assert.deepEqual(seen.sort(), ['So.', 'They left.', 'Use it now.']);
});

test('the same sentence with and without a range is cached separately', async () => {
  let runs = 0;
  const review = definePlugin<{ hit: null }>()({
    name: 'review',
    mode: 'async',
    scope: 'sentence',
    async run({ sentence, range }) {
      runs++;
      return sentence.words.some(({ opaque }) => opaque)
        ? []
        : [{ type: 'hit', range }];
    },
  });
  const grader = new Grader({ plugins: [review] });
  const session = grader.createSession({ historyBytes: 0 });
  const text = 'Use it now.\nUse it now.';
  const opaque = [{ start: 4, end: 6 }];
  session.update(text, { opaque });
  const { result } = await session.flush();
  assert.equal(runs, 2);
  assert.deepEqual(
    result.issues.map(({ range }) => range.start),
    [12]
  );
  // Dropping one version keeps the result of the other.
  session.apply({ from: 0, to: 12, insert: '' });
  assert.equal((await session.flush()).result.issues.length, 1);
  assert.equal(runs, 2);
  session.update('Use it now.', { opaque });
  assert.deepEqual((await session.flush()).result.issues, []);
  assert.equal(runs, 3);
});

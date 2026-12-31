import assert from 'node:assert/strict';
import test from 'node:test';
import {
  defineLanguage,
  defineSegmenter,
  Grader,
  passages,
  type Rule,
  type Segmenter,
  type IncrementalContext,
} from '@gt-grader/core';

// This language uses one space-delimited token per sentence, independent
// of the script used for that token. The splitter deliberately omits forms.
function* split(text: string) {
  for (const m of text.matchAll(/[^\s\u0085]+/gu)) {
    const start = m.index;
    const end = start + m[0].length;
    yield { start, end, words: [{ start, end }] };
  }
}

function track(context: IncrementalContext = 'line') {
  const inputs: string[] = [];
  const segmenter = defineSegmenter((text, locale) => {
    assert.equal(locale, 'qaa');
    inputs.push(text);
    return split(text);
  }, context);
  return { inputs, segmenter };
}

const scoring = { sentence: () => 1 };
const mark: Rule = (_text, sentence) => sentence.words;

test('line segmentation keeps offsets, normalizes tokens and uses only the changed line', () => {
  const { inputs, segmenter } = track();
  const language = defineLanguage({
    locale: 'qaa',
    segmenter,
    scoring,
    rules: { mark },
    blockLocal: [mark, scoring.sentence],
    ruleNamespace: () => 'example',
  });
  const grader = new Grader({ languages: [language] });
  const session = grader.createSession();
  const text = '水\n🙂\r\nλ\u0085🦊\u2028e\u0301\u2029ж\vかな\fZ';
  assert.deepEqual(session.update(text).result, grader.grade(text));
  const from = text.indexOf('🦊');
  inputs.length = 0;
  const edited = session.apply({ from, to: from + 2, insert: '🐾 赤' });
  assert.deepEqual(inputs, ['🐾 赤']);
  assert.deepEqual(edited.result, grader.grade(text.replace('🦊', '🐾 赤')));
  assert.equal(edited.result.issues[0]?.type, 'example.mark');
  inputs.length = 0;
  assert.deepEqual(session.update(text).result, grader.grade(text));
  assert.deepEqual(inputs, ['🦊', text]);
  session.dispose();
});

test('a segmenter override must declare its own guarantees', () => {
  const { segmenter, inputs } = track();
  const calls: string[] = [];
  const override: Segmenter = (text) => {
    calls.push(text);
    return split(text);
  };
  const session = new Grader({
    languages: [
      { locale: 'qaa', segmenter, scoring, blockLocal: [scoring.sentence] },
    ],
    segmenter: override,
  }).createSession();
  session.update('one\ntwo\nthree');
  session.apply({ from: 4, to: 7, insert: 'dos' });
  assert.deepEqual(inputs, []);
  assert.deepEqual(calls, ['one\ntwo\nthree', 'one\ndos\nthree']);
  session.dispose();
});

test('document-aware callbacks fall back to full analysis after replacing local rules', () => {
  const { segmenter, inputs } = track();
  const language = {
    locale: 'qaa',
    segmenter,
    scoring,
    rules: { mark },
    blockLocal: [mark, scoring.sentence],
  };
  const needsDocument: Rule = (text, sentence) =>
    text.startsWith('a') ? sentence.words : [];
  const grader = new Grader({
    languages: [{ ...language, rules: { mark: needsDocument } }],
  });
  const session = grader.createSession();
  assert.equal(session.update('a\nb\nc').result.issues.length, 3);
  const changed = session.apply({ from: 0, to: 1, insert: 'x' });
  assert.deepEqual(inputs, ['a\nb\nc', 'x\nb\nc']);
  assert.deepEqual(changed.result, grader.grade('x\nb\nc'));
  assert.deepEqual(changed.result.issues, []);
  session.dispose();
});

test('custom lookahead bounds determine when a long line can be partitioned', () => {
  const text = '土 火 水 風 '.repeat(500);
  for (const context of [
    'line' as const,
    { words: 2, codeUnits: 4 },
    { words: 5000, codeUnits: 0 },
    { words: 0, codeUnits: 5000 },
  ]) {
    const { segmenter, inputs } = track(context);
    const grader = new Grader({
      languages: [
        { locale: 'qaa', segmenter, scoring, blockLocal: [scoring.sentence] },
      ],
    });
    const session = grader.createSession();
    session.update(text);
    inputs.length = 0;
    const changed = session.apply({ from: 400, to: 401, insert: '木' });
    if (context !== 'line' && context.words === 2)
      assert.ok(
        inputs.reduce((sum, input) => sum + input.length, 0) < text.length / 2
      );
    else
      assert.deepEqual(inputs, [text.slice(0, 400) + '木' + text.slice(401)]);
    assert.deepEqual(
      changed.result,
      grader.grade(text.slice(0, 400) + '木' + text.slice(401))
    );
    session.dispose();
  }
});

test('custom passages rejoin after edits with fresh offsets and duplicate inputs', async () => {
  const { segmenter, inputs } = track();
  const calls: string[] = [];
  const grader = new Grader({
    languages: [
      { locale: 'qaa', segmenter, scoring, blockLocal: [scoring.sentence] },
    ],
    plugins: [
      {
        name: 'review',
        mode: 'async',
        scope: passages({ minWords: 2, targetWords: 3 }),
        async run({ text, range }) {
          calls.push(text);
          return [{ type: 'group', range }];
        },
      },
    ],
  });
  const session = grader.createSession();
  let text = Array.from({ length: 300 }, (_, i) => '水 ' + (i % 10)).join('\n');
  session.update(text);
  await session.flush();
  assert.equal(calls.length, 10);
  inputs.length = calls.length = 0;
  const from = text.indexOf('水 2');
  text = text.slice(0, from) + '🌿' + text.slice(from + 1);
  session.apply({ from, to: from + 1, insert: '🌿' });
  const done = await session.flush();
  assert.deepEqual(calls, ['🌿 2']);
  assert.ok(inputs.join('').length < 40);
  assert.deepEqual(done.result, await grader.gradeAsync(text));
  for (const replacement of ['x', 'x\r\ny z', 'a b c', '', '𐐀\u2028水 木']) {
    const next = replacement + '\n' + text;
    session.update(next);
    assert.deepEqual(
      (await session.flush()).result,
      await grader.gradeAsync(next)
    );
  }
  session.dispose();
});

test('reject invalid restart guarantees and namespace declarations', () => {
  for (const context of [
    { words: -1, codeUnits: 0 },
    { words: 0, codeUnits: 1.5 },
    { words: Infinity, codeUnits: 2 },
  ]) {
    assert.throws(() => defineSegmenter(split, context), /incremental context/);
    assert.throws(
      () =>
        new Grader({
          scoring,
          segmenter: Object.assign((text: string) => split(text), {
            incremental: context,
          }),
        }),
      /incremental context/
    );
  }
  assert.throws(
    () =>
      defineLanguage({ locale: 'qaa', blockLocal: [null as unknown as Rule] }),
    /blockLocal/
  );
  assert.throws(
    () =>
      new Grader({
        languages: [
          {
            locale: 'qaa',
            scoring,
            rules: { mark },
            ruleNamespace: () => 'bad.namespace',
          },
        ],
      }),
    /namespace/
  );
});

test('a sentence scorer sees the whole document until it opts into fragments', () => {
  const { segmenter, inputs } = track();
  // This grade depends on the start of the document, far from the sentence.
  const sentence = (_sentence: unknown, text: string) =>
    text.startsWith('a') ? 2 : 4;
  const grader = new Grader({
    languages: [{ locale: 'qaa', segmenter, scoring: { sentence } }],
  });
  const session = grader.createSession();
  assert.equal(session.update('a\nb\nc').result.score, 2);
  const changed = session.apply({ from: 0, to: 1, insert: 'x' });
  assert.deepEqual(inputs, ['a\nb\nc', 'x\nb\nc']);
  assert.equal(changed.result.score, 4);
  session.dispose();
});

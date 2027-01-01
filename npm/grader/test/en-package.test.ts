import assert from 'node:assert/strict';
import test from 'node:test';
import { enUS } from '@gt-grader/en-us';
import { segment } from '@gt-grader/en/segmenter';
import { Grader, grade } from 'gt-grader';
import { Grader as CoreGrader, defineLanguage } from '@gt-grader/core';
import { loadDev } from '../benchmark/corpus.ts';

test('the English package and grader agree on words, sentences and original ranges', () => {
  const core = new CoreGrader({ languages: [enUS] });
  const explicit = new Grader({ segmenter: segment });
  const rules = Object.values(enUS.rules);
  for (const { id, text } of loadDev().rows) {
    const sentences = segment(text);
    const result = grade(text);
    assert.deepEqual(core.grade(text), result, id);
    assert.deepEqual(explicit.grade(text), result, id);
    const findings = [];
    for (const sentence of sentences) {
      for (const rule of rules) {
        for (const { type, start, end } of rule(text, sentence))
          findings.push({ type, range: { start, end } });
      }
    }
    findings.sort(
      (a, b) => a.range.start - b.range.start || b.range.end - a.range.end
    );
    assert.deepEqual(
      findings,
      result.issues.filter(
        ({ type }) =>
          type !== 'difficulty.hard' && type !== 'difficulty.veryHard'
      ),
      id
    );
    assert.equal(result.counts.sentences, sentences.length, id);
    assert.equal(
      result.counts.words,
      sentences.reduce((n, s) => n + s.words.length, 0),
      id
    );
    let cursor = 0;
    for (const sentence of sentences) {
      assert.ok(cursor <= sentence.start && sentence.end <= text.length, id);
      cursor = sentence.start;
      for (const { start, end, form } of sentence.words) {
        assert.ok(cursor <= start && start < end && end <= sentence.end, id);
        assert.equal(form.normalize('NFC'), form, id);
        cursor = end;
      }
      cursor = sentence.end;
    }
  }
});

test('the locale chooses English scoring and usage even when callers supply the splitter', () => {
  const text = 'The photon was quickly detected.';
  const english = new Grader({ segmenter: segment }).grade(text);
  const other = new Grader({
    locale: 'fr',
    segmenter: segment,
    scoring: { sentence: () => 1 },
  }).grade(text);
  assert.equal(other.counts.words, english.counts.words);
  assert.equal(other.counts.sentences, english.counts.sentences);
  assert.ok(english.score > other.score);
  assert.deepEqual(other.issues, []);
  assert.deepEqual(
    english.issues.map((issue) => issue.type),
    ['english.passive']
  );
});

test('replacing or adding a named rule leaves the shared English rules intact', () => {
  const text = 'It was quickly reviewed.';
  const custom = defineLanguage({
    ...enUS,
    rules: {
      ...enUS.rules,
      ...enUS.optionalRules,
      passive: () => [],
      opening: (_text, { words }) => [words[0]],
    },
  });
  const grader = new CoreGrader({ languages: [custom] });
  assert.deepEqual(grader.grade(text).issues, [
    { type: 'language.opening', range: { start: 0, end: 2 } },
    { type: 'english.adverb', range: { start: 7, end: 14 } },
  ]);
  assert.deepEqual(
    grade(text).issues.map(({ type }) => type),
    ['english.passive']
  );
});

test('English names are independent of compilation and cannot be inherited by replacement rules', () => {
  const text = 'It was quickly reviewed.';
  const extended = defineLanguage({
    ...enUS,
    rules: { ...enUS.rules, custom: () => [] },
  });
  assert.deepEqual(
    new CoreGrader({ languages: [extended] }).grade(text),
    grade(text)
  );
  const replaced = defineLanguage({
    ...enUS,
    rules: {
      ...enUS.rules,
      ...enUS.optionalRules,
      passive: (_text, { words }) => [words[0]],
    },
  });
  assert.deepEqual(
    new CoreGrader({ languages: [replaced] }).grade(text).issues,
    [
      { type: 'language.passive', range: { start: 0, end: 2 } },
      { type: 'english.adverb', range: { start: 7, end: 14 } },
    ]
  );
  assert.throws(
    () => defineLanguage({ locale: 'en', rules: { 'not.local': () => [] } }),
    /invalid name/
  );
});

test('extending English keeps document context available to custom rules after edits', () => {
  const language = defineLanguage({
    ...enUS,
    rules: {
      ...enUS.rules,
      opening(text, { words }) {
        if (!text.startsWith('Show') || words[0].form !== 'closing') return [];
        return [words[0]];
      },
    },
  });
  const grader = new CoreGrader({ languages: [language] });
  const session = grader.createSession();
  const text = 'Show.\n' + 'A short line.\n'.repeat(200) + 'Closing words.';
  const start = text.indexOf('Closing');
  assert.deepEqual(session.update(text).result.issues, [
    { type: 'language.opening', range: { start, end: start + 7 } },
  ]);
  const changed = session.apply({ from: 0, to: 4, insert: 'Hide' });
  assert.deepEqual(changed.result, grader.grade(text.replace('Show', 'Hide')));
  assert.deepEqual(changed.result.issues, []);
  session.dispose();
});

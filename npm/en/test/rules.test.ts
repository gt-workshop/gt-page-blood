import assert from 'node:assert/strict';
import test from 'node:test';
import { en } from '@gt-grader/en';
import { segment } from '@gt-grader/en/segmenter';

test('each English rule returns its qualified issue type and source spans', () => {
  const expected: Record<string, string[]> = {
    passive: ['was very carefully reviewed'],
    hiddenAction: ['made a decision'],
    weakVerbUse: ['ran quickly'],
    qualifier: ['probably'],
    filler: ['Basically'],
    complex: ['terminate'],
    negativeOrIndirect: ['not uncommon'],
    intensifier: ['very'],
    adverb: ['quickly', 'carefully'],
  };
  assert.ok(Object.isFrozen(en.rules));
  assert.ok(Object.isFrozen(en.optionalRules));
  assert.ok(!('adverb' in en.rules));
  const rules = { ...en.rules, ...en.optionalRules };
  assert.deepEqual(Object.keys(rules), Object.keys(expected));
  const text =
    'Basically, we probably made a decision. She ran quickly. It was very carefully reviewed. It is not uncommon to terminate one.';
  const sentences = segment(text);
  for (const [name, rule] of Object.entries(rules)) {
    const matches: string[] = [];
    for (const sentence of sentences) {
      for (const { type, start, end } of rule(text, sentence)) {
        assert.equal(type, `english.${name}`);
        matches.push(text.slice(start, end));
      }
    }
    assert.deepEqual(matches, expected[name], name);
  }
});

test('overlapping English rules preserve original document offsets', () => {
  const text = '🙂 Go. It’s been quickly reviewed.';
  const sentence = segment(text)[1];
  const [passive] = en.rules.passive(text, sentence);
  const [adverb] = en.optionalRules.adverb(text, sentence);
  const type: 'english.passive' = passive.type;
  assert.equal(type, 'english.passive');
  assert.equal(
    text.slice(passive.start, passive.end),
    '’s been quickly reviewed'
  );
  assert.equal(adverb.type, 'english.adverb');
  assert.equal(text.slice(adverb.start, adverb.end), 'quickly');
});

test('a direct English rule respects punctuation and phrase boundaries', () => {
  const text = 'We made, a decision. Generally speaking, we made a decision.';
  const issues = segment(text).flatMap((sentence) =>
    en.rules.hiddenAction(text, sentence)
  );
  assert.deepEqual(issues, [
    {
      type: 'english.hiddenAction',
      start: text.indexOf('made a decision'),
      end: text.length - 1,
    },
  ]);
});

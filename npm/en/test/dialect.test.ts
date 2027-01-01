import assert from 'node:assert/strict';
import test from 'node:test';
import { defineEnglish, en } from '@gt-grader/en';

type English = typeof en;

function complex(language: English, text: string) {
  return language
    .segmenter(text)
    .flatMap((sentence) => language.rules.complex(text, sentence))
    .map(({ start, end }) => text.slice(start, end));
}

function grade(language: English, text: string) {
  return language.scoring.sentence(language.segmenter(text)[0], text);
}

test('a dialect adds words without changing shared English or other dialects', () => {
  const british = defineEnglish({
    locale: 'en-GB',
    complexVerbs: ['utilise'],
    complexPhrases: ['at this juncture'],
    terms: { aviation: { specialist: ['aerofoil'] } },
  });
  const text = 'We utilised it at this juncture prior to lunch.';
  assert.deepEqual(complex(british, text), [
    'utilised',
    'at this juncture',
    'prior to',
  ]);
  assert.deepEqual(complex(en, text), ['prior to']);
  assert.deepEqual(complex(defineEnglish({ locale: 'en-AU' }), text), [
    'prior to',
  ]);
  const wing = 'The aerofoil is new.';
  assert.ok(grade(british, wing) > grade(en, wing));
  assert.equal(british.locale, 'en-GB');
});

test('compiled rules keep the dialect and reject another dialect’s matchers', () => {
  const dialect = defineEnglish({ locale: 'en-GB', complexVerbs: ['utilise'] });
  const text = 'We utilise it.';
  const [sentence] = dialect.segmenter(text);
  const selected = new Map([['complex', dialect.rules.complex]]);
  assert.deepEqual(dialect.compileRules(selected)?.(text, sentence), [
    { type: 'complex', start: 3, end: 10 },
  ]);
  assert.equal(en.compileRules(selected), undefined);
  assert.equal(en.ruleNamespace('complex', dialect.rules.complex), 'language');
});

test('shared grammar reads spellings and time zones from every dialect', () => {
  const passive = (text: string) =>
    en.rules
      .passive(text, en.segmenter(text)[0])
      .map(({ start, end }) => text.slice(start, end));
  assert.deepEqual(passive('The lesson was learnt.'), ['was learnt']);
  assert.deepEqual(passive('The lesson was learned.'), ['was learned']);
  for (const word of ['neighborly', 'neighbourly']) {
    const text = `A ${word} chat helps.`;
    assert.deepEqual(en.optionalRules.adverb(text, en.segmenter(text)[0]), []);
  }
  for (const zone of ['BST', 'AEST', 'EST'])
    assert.equal(
      en.segmenter(`The first call is at 9 a.m. ${zone} on Friday.`).length,
      1
    );
  assert.equal(
    grade(en, 'We waited whilst the team ate.') -
      grade(en, 'We waited around the team ate.') >
      0,
    true
  );
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { grade, Grader } from 'gt-grader';
import { adverb } from 'gt-grader/plugins';
import { everyCheck, findings as matches } from './findings.ts';

test('code identifiers preserve the surrounding prose and its offsets', () => {
  const text =
    '🙂 readonly, Readonly, readOnly, textOnly, saveLocally, ALREADY_EXISTS, RUN_LOCALLY. The newApp was QUICKLY installed. It runs weekly.';
  assert.deepEqual(matches(text, 'english.adverb'), ['QUICKLY', 'weekly']);
  assert.deepEqual(matches(text, 'english.passive'), ['was QUICKLY installed']);
  assert.deepEqual(matches('It works _quickly_.', 'english.adverb'), [
    'quickly',
  ]);

  const custom = new Grader({
    plugins: [adverb()],
    segmenter: () => [
      { start: 0, end: 6, words: [{ start: 0, end: 6, form: 'quickly' }] },
    ],
  });
  assert.deepEqual(custom.grade('goFast').issues, [
    { type: 'english.adverb', range: { start: 0, end: 6 } },
  ]);
});

test('always stays inside passive phrases without a separate adverb issue', () => {
  const text =
    "Always check your work. ALWAYS save. The mode is 'always'. Files are always checked carefully.";
  assert.deepEqual(matches(text, 'english.adverb'), ['carefully']);
  assert.deepEqual(matches(text, 'english.passive'), ['are always checked']);
});

test('quoted option values leave adverbs in surrounding prose intact', () => {
  const text =
    '🪶 The mode \'slowly\' slowly prints a digit. Choose "slowly", ‘slowly’, “slowly” or `slowly`. ' +
    'She said, “We slowly test carefully.”';
  const hits = everyCheck
    .grade(text)
    .issues.filter(({ type }) => type === 'english.adverb');
  assert.deepEqual(
    hits.map(({ range }) => range.start),
    [
      text.indexOf('slowly prints'),
      text.indexOf('slowly test'),
      text.indexOf('carefully'),
    ]
  );
});

test('coordinated adjectives and schedules differ from action modifiers', () => {
  const adjectives =
    'Fixed monthly or annual fees are fiddly. The service helps people who are deaf or hard of hearing.';
  assert.deepEqual(matches(adjectives, 'english.adverb'), []);
  const adverbs =
    'We pay monthly or yearly. He works hard. We keep sending checks weekly.';
  assert.deepEqual(matches(adverbs, 'english.adverb'), [
    'monthly',
    'yearly',
    'hard',
    'weekly',
  ]);
});

test('an adjective describing a kept object is not an adverb', () => {
  const text =
    'Caching keeps repeat runs fast. The server runs fast. Keep running fast.';
  assert.deepEqual(matches(text, 'english.adverb'), ['fast', 'fast']);
});

test('only words that add mere emphasis are intensifiers', () => {
  assert.deepEqual(
    matches(
      'It is very cold. The plan is completely new. We were really tired. ' +
        'The hall was utterly silent.',
      'english.intensifier'
    ),
    ['very', 'completely', 'really', 'utterly']
  );
  assert.deepEqual(
    matches(
      'The room was so small. It is quite late. This is especially useful in May. ' +
        'The field is highly technical. This very room was full.',
      'english.intensifier'
    ),
    []
  );
});

test('a weak verb pair needs a stronger verb that fits the sentence', () => {
  assert.deepEqual(
    matches(
      'She ran quickly. He looked closely at the map. They held tightly to the rope. ' +
        'I thought carefully about it. We walked slowly home.',
      'english.weakVerbUse'
    ),
    [
      'ran quickly',
      'looked closely',
      'held tightly',
      'thought carefully',
      'walked slowly',
    ]
  );
  assert.deepEqual(
    matches(
      'Look closely. She held the rope tightly. Think carefully before you reply. ' +
        'The server runs fast. Prices went up rapidly. The door was closed loudly. ' +
        'The lamp burned brightly colored paper.',
      'english.weakVerbUse'
    ),
    []
  );
});

test('literal syntax and recursive depth differ from rhetorical emphasis', () => {
  const text =
    'Take the instructions literally. The escapes render literally. Inputs are passed literally. ' +
    'Read the text literally written between the delimiters. ' +
    'The operator is rendered literally with its brackets. ' +
    'A deeply frozen copy is deeply read-only. She literally jumped for joy and was deeply grateful.';
  assert.deepEqual(
    grade(text)
      .issues.map(({ type, range }) => [type, range.start])
      .slice(-1),
    [['english.filler', text.indexOf('literally jumped')]]
  );
  assert.deepEqual(matches(text, 'english.filler'), ['literally']);
  assert.deepEqual(matches(text, 'english.adverb'), ['deeply']);
});

test('compound adverbs respect adjective endings and retain their hyphens', () => {
  const text =
    '🔔 Read-only user-friendly tools run non-interactively. Compare case‑insensitively. ' +
    'The on-the-fly conversion uses family-friendly names.';
  assert.deepEqual(matches(text, 'english.adverb'), [
    'non-interactively',
    'case‑insensitively',
  ]);
});

test('likely can modify a verb or describe a noun', () => {
  const text =
    'A likely result. The result is likely to change. A likely region is a fallback. ' +
    'Files were likely moved. We likely missed it. They will likely return.';
  assert.deepEqual(matches(text, 'english.adverb'), [
    'likely',
    'likely',
    'likely',
  ]);
});

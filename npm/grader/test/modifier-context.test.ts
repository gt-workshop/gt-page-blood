import assert from 'node:assert/strict';
import test from 'node:test';
import { grade, Grader } from 'gt-grader';
import { findings as matches } from './findings.ts';

test('code identifiers preserve the surrounding prose and its offsets', () => {
  const text =
    '🙂 readonly, Readonly, readOnly, textOnly, saveLocally, ALREADY_EXISTS, RUN_LOCALLY. The newApp was ALREADY installed. It runs weekly.';
  assert.deepEqual(matches(text, 'english.adverb'), ['ALREADY', 'weekly']);
  assert.deepEqual(matches(text, 'english.passive'), ['was ALREADY installed']);
  assert.deepEqual(matches('It works _quickly_.', 'english.adverb'), [
    'quickly',
  ]);

  const custom = new Grader({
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
    '🪶 The mode \'often\' often prints a digit. Choose "often", ‘often’, “often” or `often`. ' +
    'She said, “We often test carefully.”';
  const hits = grade(text).issues.filter(
    ({ type }) => type === 'english.adverb'
  );
  assert.deepEqual(
    hits.map(({ range }) => range.start),
    [
      text.indexOf('often prints'),
      text.indexOf('often test'),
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

test('an adjective describing a kept object is separate from a weak verb pair', () => {
  const text =
    'Caching keeps repeat runs fast. The server runs fast. Keep running fast.';
  assert.deepEqual(matches(text, 'english.adverb'), ['fast', 'fast']);
  assert.deepEqual(matches(text, 'english.weakVerbUse'), [
    'runs fast',
    'running fast',
  ]);
});

test('so can introduce a purpose or result clause or express degree', () => {
  const clauses =
    'Leave room so small boats fit. We mark entries, so previously reviewed items are skipped. Save often so newly edited lines appear.';
  assert.deepEqual(matches(clauses, 'english.intensifier'), []);
  const degree =
    'The room was so small that we left. They ran so quickly that birds fled. We found so many small boats.';
  assert.deepEqual(matches(degree, 'english.intensifier'), ['so', 'so', 'so']);
});

test('literal syntax and recursive depth differ from rhetorical emphasis', () => {
  const text =
    'Take the instructions literally. The escapes render literally. Inputs are passed literally. ' +
    'Read the text literally written between the delimiters. ' +
    'The operator is rendered literally with its brackets. ' +
    'A deeply frozen copy is deeply read-only. She literally jumped for joy and was deeply grateful.';
  const flags = grade(text).issues.filter(
    ({ type }) => type === 'english.filler' || type === 'english.intensifier'
  );
  assert.deepEqual(
    flags.map(({ type, range }) => [type, range.start]),
    [
      ['english.filler', text.indexOf('literally jumped')],
      ['english.intensifier', text.indexOf('deeply grateful')],
    ]
  );
  assert.deepEqual(matches(text, 'english.adverb'), []);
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

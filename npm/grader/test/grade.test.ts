import assert from 'node:assert/strict';
import test from 'node:test';
import { grade } from 'gt-grader';

test('plain and accented words count the same vowel runs and silent endings', () => {
  for (const text of [
    'Cafe resume.',
    'Café résumé.',
    'Cafe\u0301 re\u0301sume\u0301.',
  ]) {
    const {
      counts: { letters, words },
      score,
    } = grade(text);
    assert.deepEqual(
      { letters, words, score },
      { letters: 10, words: 2, score: 3 }
    );
  }
  assert.equal(grade('An eagle landed beside a quiet lake.').score, 4);
  assert.equal(grade('Reevaluate the idea.').score, 5);
});

test('familiar readings of ambiguous words remain easy for general readers', () => {
  for (const text of [
    'She tied a bow in her hair.',
    'He put the file on my desk.',
    'They left a mark on the wall.',
    'We watched the ship leave the port.',
    'We parked by the track.',
    'The whole class went out to play.',
    'The team won the game by one point.',
    'My phone is in sleep mode.',
    'Her knee began to bleed.',
    'Can you gauge how he feels?',
    'The key is under the mat.',
    'The leaves fell to the ground.',
    'We had a light lunch at home.',
    'Sam took the lead.',
    'We still have time to change the plan.',
  ]) {
    assert.ok(grade(text).score <= 5, text);
  }
});

test('formatting and case alone cannot make a sentence more technical', () => {
  const source = 'This code has too many lines.';
  const result = grade(source);
  for (const variant of [
    source.toUpperCase(),
    source.toLowerCase(),
    source.replaceAll(' ', '\u00a0'),
    '  “' + source + '”  ',
  ]) {
    assert.equal(grade(variant).score, result.score);
  }
});

test('writing to a file carries no legal penalty or difficulty warning', () => {
  const text =
    'The CLI writes the results to your files so you can review them alongside your code in Git.';
  const result = grade(text);
  assert.equal(result.counts.words, 18);
  assert.equal(result.score, 8);
  assert.deepEqual(result.issues, []);
  assert.equal(grade('She writes.').score, 3);
  assert.equal(grade('The court issued two writs.').score, 8);
});

test('embedded subjects add a delay before the main verb', () => {
  const nested = 'The map the guide drew showed the path.';
  const direct = 'The guide drew a map of the path.';
  assert.ok(grade(nested).score > grade(direct).score);
});

test('a change of subject resets evidence for specialist words', () => {
  const topic = 'My team played a game of chess.';
  const everyday = 'I put the file on my desk.';
  const combined = grade(topic + ' ' + everyday);
  const low = Math.min(grade(topic).score, grade(everyday).score);
  const high = Math.max(grade(topic).score, grade(everyday).score);
  assert.ok(combined.score >= low && combined.score <= high);
  assert.equal(combined.counts.sentences, 2);
});

test('technical readings have to transfer to other words and settings', () => {
  for (const [plain, specialist] of [
    ['They fixed the link.', 'They adjusted the subnet.'],
    ['Put the chair by the door.', 'Measure the mortise in the door.'],
    ['We tied the rope.', 'We tied the halyard.'],
    ['The card has a picture.', 'The poster needs the crop marks.'],
    ['She drew a thin line.', 'She adjusted the glyph spacing.'],
  ]) {
    assert.ok(grade(plain).score < grade(specialist).score, specialist);
  }
});

test('an intervening clause does not turn two common words into jargon', () => {
  const text = 'I lost my key and the staff helped me look.';
  assert.ok(grade(text).score <= 6);
});

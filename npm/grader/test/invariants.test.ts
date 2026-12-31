import assert from 'node:assert/strict';
import test from 'node:test';
import { Grader } from 'gt-grader';
import { Grader as CoreGrader } from '@gt-grader/core';
import { enUS } from '@gt-grader/en-us';
import { withDifficulty } from './difficulty.ts';

const options = [
  undefined,
  Object.freeze({
    locale: 'en-US',
    plugins: withDifficulty({ hard: 10, veryHard: 14 }),
  }),
  Object.freeze({ plugins: withDifficulty({ hard: 1, veryHard: 2 }) }),
  Object.freeze({ plugins: withDifficulty({ hard: 17, veryHard: 18 }) }),
] as const;

function check(text: string, settings?: (typeof options)[number]) {
  const grader = new Grader(settings);
  const result = grader.grade(text);
  const snapshot = structuredClone(result);
  assert.deepEqual(grader.grade(text), snapshot);
  const core = settings
    ? new CoreGrader({ languages: [enUS], ...settings })
    : new CoreGrader({ languages: [enUS] });
  assert.deepEqual(core.grade(text), snapshot);
  assert.deepEqual(result, snapshot);

  const { counts, score, issues } = result;
  const { words, letters, sentences } = counts;
  assert.deepEqual(Object.keys(result).sort(), ['counts', 'issues', 'score']);
  assert.deepEqual(Object.keys(counts).sort(), [
    'letters',
    'sentences',
    'words',
  ]);
  assert.ok(Number.isSafeInteger(words) && words >= 0);
  assert.ok(Number.isSafeInteger(sentences) && sentences >= 0);
  assert.equal(letters, text.normalize('NFC').match(/\p{L}/gu)?.length ?? 0);
  assert.ok(
    Number.isFinite(score) &&
      (words === 0 ? score === 0 : score >= 1 && score <= 18)
  );
  assert.ok(Array.isArray(issues));
  let previousStart = 0;
  for (const issue of issues) {
    const {
      type,
      range: { start, end },
    } = issue;
    assert.deepEqual(Object.keys(issue).sort(), ['range', 'type']);
    assert.deepEqual(Object.keys(issue.range).sort(), ['end', 'start']);
    assert.equal(typeof type, 'string');
    assert.ok(Number.isInteger(start) && Number.isInteger(end));
    assert.ok(previousStart <= start && start < end && end <= text.length);
    // A code point starting one unit before a boundary must not straddle it.
    for (const offset of [start, end]) {
      assert.ok((text.codePointAt(offset - 1) ?? 0) <= 0xffff);
    }
    previousStart = start;
  }
  return result;
}

test('the bundled and explicitly configured English graders handle empty input, malformed UTF-16 and long runs', () => {
  for (const text of [
    '',
    '\0\t\r\n\u00a0',
    '?!…—👩‍🔬',
    '\u0301\u0308',
    '\ud800x\udc00',
    'a'.repeat(8192),
    '!?'.repeat(4096),
  ]) {
    check(text);
  }
});

test('canonical forms have the same counts and score', () => {
  const text = '𐐀 Café.\r\nZoë sent a résumé to Åsa.';
  const composed = check(text);
  const decomposed = check(text.normalize('NFD'));
  assert.deepEqual(composed.counts, decomposed.counts);
  assert.equal(composed.score, decomposed.score);
});

test('findings point into each occurrence in the original UTF-16 text', () => {
  const sentence = 'The form was quickly reviewed by Kim.';
  const prefix = '📝 Cafe\u0301.\r\n';
  const text = prefix + sentence + '\n\n' + sentence;
  const reference = check(sentence).issues;
  assert.ok(reference.length > 0);
  const { issues } = check(text);
  for (const offset of [prefix.length, text.lastIndexOf(sentence)]) {
    assert.ok(
      reference.some(({ range: { start, end }, type }) =>
        issues.some(
          (issue) =>
            issue.range.start === offset + start &&
            issue.range.end === offset + end &&
            issue.type === type
        )
      )
    );
  }
});

test('seeded mixtures of Unicode, whitespace and punctuation satisfy the contract', () => {
  const fragments = [
    'word',
    'quickly',
    'was reviewed',
    '3.14',
    'Dr.',
    'don’t',
    'co-op',
    'e\u0301',
    '\u0308',
    '東京',
    'α',
    '𐐀',
    '🧑‍💻',
    '\u200b',
    '\u202e',
    '\n',
    '\r\n',
    '\t',
    ' ',
    '\u00a0',
    '!',
    '?!',
    '...',
    '—',
    '“',
    '”',
    '\0',
    '\ud800',
    '\udc00',
  ];
  let seed = 0x51ed;
  function pick(limit: number) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return (seed >>> 16) % limit;
  }
  for (let i = 0; i < 64; i++) {
    const text = Array.from(
      { length: 1 + pick(32) },
      () => fragments[pick(fragments.length)]
    ).join('');
    check(text, options[i % options.length]);
  }
});

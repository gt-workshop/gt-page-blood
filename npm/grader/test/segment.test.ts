import assert from 'node:assert/strict';
import test from 'node:test';
import { segment } from '@gt-grader/en/segmenter';

test('special tokens stay whole even when they are the only one on a line', () => {
  for (const token of [
    '1,234',
    '1\u00a0234',
    '1\u2009234',
    '1\u202f٢٣٤',
    '12:٣٠',
    '3/4',
    '.75',
    'U.S',
    'name@example.org',
    'https://localhost/path',
  ]) {
    const text = 'Use ' + token + ' here.';
    const [sentence] = segment(text);
    assert.deepEqual(
      sentence.words.map(({ start, end }) => text.slice(start, end)),
      ['Use', token, 'here']
    );
  }
});

test('plain words have the same forms and offsets beside a URL', () => {
  for (const text of ["Don't re-use it.", '👋 Zoe\u0308’s co‑op closed.']) {
    const [plain] = segment(text);
    const [withUrl] = segment(text + ' Visit https://localhost/path.');
    assert.deepEqual(plain, withUrl);
  }
});

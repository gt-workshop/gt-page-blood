import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inMarkdown, inWords, summarize } from '../report.mjs';

const TRIAL = {
  coldStart: 450,
  typing: Array.from({ length: 19 }, (_, i) => 19 - i),
  initialGrade: 180,
  regrade: 150,
  reopen: 420,
};
const row = (rows, metric) => rows.find((one) => one.metric === metric);

test('starts count once for each run, and typing counts every key', () => {
  const rows = summarize([TRIAL, { ...TRIAL, coldStart: 550, typing: [130] }]);
  assert.equal(row(rows, 'coldStart').samples, 2);
  assert.equal(row(rows, 'coldStart').median, 500);
  assert.equal(row(rows, 'typing').samples, 20);
  assert.equal(row(rows, 'typing').median, 10.5);
  assert.equal(row(rows, 'typing').p95, 19);
  assert.ok(rows.every(({ isOver }) => !isOver));
});

test('a few slow keys and a slow grade are over the limit', () => {
  const typing = [...TRIAL.typing, 100, 100];
  const rows = summarize([{ ...TRIAL, typing, regrade: 1200 }]);
  const over = rows.filter(({ isOver }) => isOver);
  assert.deepEqual(
    over.map(({ metric }) => metric),
    ['typing', 'regrade']
  );
});

test('a time that is missing or impossible is no good result', () => {
  for (const trials of [
    [],
    [{ ...TRIAL, initialGrade: NaN }],
    [{ ...TRIAL, reopen: -1 }],
    [{ ...TRIAL, coldStart: undefined }],
    [{ ...TRIAL, typing: [] }],
    [{ ...TRIAL, keyToInput: [1] }, TRIAL],
  ])
    assert.throws(() => summarize(trials), /is missing or impossible/);
});

test('both versions are side by side', () => {
  const ours = summarize([{ ...TRIAL, opening: 90 }]);
  const original = summarize([{ ...TRIAL, regrade: 400 }]);
  const words = inWords({ ours, original }).split('\n');
  assert.match(words[0], /^ +limit +ours +original$/);
  assert.match(words[4], /^regrade +median +350 +150 +400 over$/);
  assert.match(words[6], /^opening +median +90$/, 'only one has this');
  const markdown = inMarkdown({ ours, original }).split('\n');
  assert.equal(markdown[1], '| --- | --- | ---: | ---: | ---: |');
  assert.equal(markdown[2], '| coldStart | median | 2000 | 450 | 450 |');
});

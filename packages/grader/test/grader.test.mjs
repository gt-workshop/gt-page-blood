// Compares grades and sessions with the original's gt-grader, which is in TypeScript, for random texts, settings and edits.
// `pnpm compare:grader` does that at length for the npm packages, which are made of the same parts.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Grader } from 'gt-grader-typescript';
import {
  adverb,
  defaultPlugins,
  sentenceDifficulty,
} from 'gt-grader-typescript/plugins';
import { seedOr } from '../../../tools/bloodjs/test/seeds.mts';
import { corpus, nearMisses } from './texts.mjs';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'grader-'));
after(() => rmSync(dir, { recursive: true }));
async function build(name, ...flags) {
  const out = join(dir, name);
  const args = ['build', 'grader', '--emit', 'js', ...flags, '-o', out];
  execFileSync(join(root, 'tools/bloodjs/bloodjs'), args, {
    cwd: root,
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  return import(pathToFileURL(join(out, 'grader.js')).href);
}
const fast = await build('fast', '--fast');
// It runs what native code runs, and counts bytes as that does.
const checked = await build('checked');

let state = seedOr(1);
const below = (n) => {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return Math.floor((state / 2 ** 32) * n);
};
const pick = (list) => list[below(list.length)];

const SENTENCES = [
  'The bridge was built by two friends, and it was quickly repaired after the storm of that year.',
  'It really is not uncommon that, in order to make a decision, we utilize a number of very different methods.',
  'Perhaps the results might be seen as somewhat interesting.',
  'Mr. Smith ran quickly to St. James at 10 a.m. Eastern time.',
  '“Is that so?” she asked. “Très bien!”',
  'The epistemological presuppositions of contemporary jurisprudence notwithstanding, practitioners habitually circumvent them.',
  'See https://example.com/a?b=c or 日本 😀 café.',
  'No.',
];
const PARTS = [
  ...SENTENCES.flatMap((text) => text.split(/(?<=[ ,.])/)),
  '\n',
  '\n\n',
  ' ',
  '. ',
  '😀',
  'é',
];
const some = (count, from) =>
  Array.from({ length: below(count) }, () => pick(from)).join(
    from === PARTS ? '' : ' '
  );
const nearMiss = nearMisses(corpus());
const sample = () =>
  pick([
    () => some(12, SENTENCES),
    () => some(40, PARTS),
    () => Array.from({ length: below(6) }, () => nearMiss(below)).join(' '),
  ])();
/** A place in a text, not inside a character. */
const place = (text, from = 0) => {
  const i = from + below(text.length - from + 1);
  return /[\uDC00-\uDFFF]/.test(text[i] ?? '') ? i - 1 : i;
};
function ranges(text) {
  const out = [];
  for (let end = 0; below(3) && end < text.length; ) {
    const start = place(text, below(3) ? end : Math.min(end + 1, text.length));
    end = place(text, start);
    if (start >= (out.at(-1)?.end ?? 0) && start < end)
      out.push({ start, end });
  }
  return out;
}

/** Settings of ours, and the grader of the original that has them. */
function grader() {
  if (!below(4))
    return [
      {
        difficulty: { hard: 10, veryHard: 14, minWords: 12 },
        rules: fast.usualRules(),
      },
      new Grader(),
    ];
  const hard = 1 + below(17);
  const veryHard = hard + 1 + below(18 - hard);
  const own = [...defaultPlugins, adverb()].filter(
    ({ name }) => name !== 'difficulty' && below(4)
  );
  const plugins = below(5)
    ? [sentenceDifficulty({ hard, veryHard }), ...own]
    : own;
  const difficulty =
    plugins.length > own.length ? { hard, veryHard, minWords: 12 } : undefined;
  return [
    { difficulty, rules: own.map(({ name }) => name) },
    new Grader({ plugins }),
  ];
}
const bytes = (text, i) => Buffer.byteLength(text.slice(0, i));
const inBytes = (text, list) =>
  list.map(({ start, end }) => ({
    start: bytes(text, start),
    end: bytes(text, end),
  }));
const plain = ({ score, counts, issues }, text = '') => ({
  score,
  counts: { ...counts },
  issues: issues.map(
    ({ type, code = type, range, start = range.start, end = range.end }) => [
      code,
      ...(text ? [bytes(text, start), bytes(text, end)] : [start, end]),
    ]
  ),
});

test("grades are those of the original's grader", () => {
  for (let i = 0; i < 400; i++) {
    const [settings, original] = grader();
    const text = sample();
    const opaque = ranges(text);
    const wanted = original.grade(text, { opaque });
    const ours = fast.Grader_grade(fast.Grader_new(settings), text, opaque);
    assert.deepEqual(
      plain(ours),
      plain(wanted),
      JSON.stringify([text, opaque, settings])
    );
    if (i % 10) continue;
    const slow = checked.Grader_grade(
      checked.Grader_new(settings),
      text,
      inBytes(text, opaque)
    );
    assert.deepEqual(
      plain(slow),
      plain(wanted, text),
      JSON.stringify([text, opaque, settings])
    );
  }
});

test("sessions keep up with edits as those of the original's grader do", () => {
  for (let i = 0; i < 60; i++) {
    const [settings, original] = grader();
    const session = original.createSession();
    const ours = fast.Session_new(settings);
    const slow = i % 10 ? undefined : checked.Session_new(settings);
    let text = '';
    let wanted;
    for (let n = 0; n < 20; n++) {
      if (n === 0 || !below(8)) {
        text = sample();
        const opaque = ranges(text);
        wanted = session.update(text, { opaque }).result;
        fast.Session_update(ours, text, opaque);
        if (slow) checked.Session_update(slow, text, inBytes(text, opaque));
      } else {
        const from = place(text);
        const to = below(2) ? from : place(text, from);
        const insert = pick(['', 'a', ' ', pick(PARTS), pick(PARTS), sample()]);
        const opaque = below(2) ? ranges(insert) : undefined;
        wanted = session.apply({ from, to, insert, opaque }).result;
        fast.Session_apply(ours, { from, to, insert, opaque });
        if (slow) {
          const range = { from: bytes(text, from), to: bytes(text, to) };
          checked.Session_apply(slow, {
            ...range,
            insert,
            opaque: opaque && inBytes(insert, opaque),
          });
        }
        text = text.slice(0, from) + insert + text.slice(to);
      }
      assert.deepEqual(
        plain(fast.Session_grade(ours)),
        plain(wanted),
        JSON.stringify(text)
      );
      if (slow)
        assert.deepEqual(
          plain(checked.Session_grade(slow)),
          plain(wanted, text),
          JSON.stringify(text)
        );
    }
  }
});

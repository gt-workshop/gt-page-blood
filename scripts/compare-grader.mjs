// Compares the built gt-grader with version 0.0.1, the last one written in TypeScript, on whole texts and on sessions
// with random edits. Each result of a session also has to equal a fresh grade of the same text. Every run uses new
// texts and edits. A difference is cut down to the shortest text that shows it.
//
//   pnpm compare:grader                    for 10 seconds
//   pnpm compare:grader --seconds 300
//   pnpm compare:grader --seed 101         the same texts and edits again
import { globSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import * as original from 'gt-grader-typescript';

const root = resolve(import.meta.dirname, '..');
const ours = await import(join(root, 'npm/grader/dist/index.js'));
const { values } = parseArgs({
  options: {
    seed: { type: 'string' },
    seconds: { type: 'string', default: '10' },
  },
});
const first = Number(values.seed ?? Math.floor(Math.random() * 1e9));
const until = performance.now() + Number(values.seconds) * 1000;

/** Numbers that are the same for the same seed (mulberry32). */
function dice(seed) {
  let state = seed;
  return (sides) => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % sides;
  };
}

/** Real texts: the evaluation set, the texts in tests, which hold the hard cases, and our documents. */
function corpus() {
  const read = (...patterns) =>
    globSync(patterns, { cwd: root, exclude: ['**/node_modules/**'] })
      .sort()
      .map((path) => readFileSync(join(root, path), 'utf8'));
  const texts = [];
  const collect = (value) => {
    if (typeof value === 'string') texts.push(value);
    else if (value && typeof value === 'object')
      Object.values(value).forEach(collect);
  };
  for (const file of read('npm/grader/evals/dev/*.jsonl'))
    for (const line of file.trim().split('\n')) collect(JSON.parse(line));
  for (const file of read('npm/*/test/*.test.ts', 'packages/grader/**/*.blood'))
    for (const [, body] of file.matchAll(/["'`]((?:\\.|[^\\\n"'`])+)["'`]/g))
      texts.push(body.replaceAll('\\n', '\n').replaceAll(/\\(.)/g, '$1'));
  for (const file of read('*.md', 'apps/*/*.md', 'apps/docs/content/**/*.md'))
    texts.push(file, ...file.split('\n\n'));
  return [...new Set(texts)];
}

const WORDS =
  "The the A a I He she It it They We Mr Mrs Ms Dr St No no Fig fig Sec Jr Sr Inc etc approx a.m p.m 10 U.S u.s Ph.D M.Sc e.g i.e vs J K B b x v v1.2 3.14 1,000 1,00 12:30 1/2 1⁄2 ½ .5 1e-5 1e+5 2e5 10⁻³ ² ⁵ 1️⃣ 3⃣ don't don’t rock-'n'-roll well-known co‑op soft­en wo⁠rd P!nk KE!HA Yahoo! naïve café CAFÉ É ß İstanbul ΟΔΟΣ 日本 हिन्दी example.com www.example.com www. http:// https://example.com/a(b)?c=d. ftp:// user@example.com foo.bar+baz@mail.co.uk x.com:8080/path x.ai's foo.js .env ./src ../lib *.ts !== ?. f(...) (?!...) { name? } `code` :dir() ::before #. _foo_ $bar said asked asks added called Lee Van der Berg O'Brien Maria's quietly aloud nothing time Time Eastern Monday morning went was walked plan see for and to in on at by park Street avenue New York London et al plus iv xix ii 1 12 123 1234 20 7".split(
    ' '
  );
const MARKS = [
  ...'.!?…‽。！？؟।,;:"\'“”‘’«»()[]{}<>/\\-–—_@#$%&*+=|`~^ \t\n',
  '...',
  '. ',
  ', ',
  '\u00a0',
  '\u2009',
  '\u202f',
  '\u2060',
  '\u00ad',
  '\u0085',
  '\u2028',
];

/** Words and marks in any order, more often with spaces between them than in real code. */
function jumble(roll) {
  let text = '';
  for (let left = 1 + roll(16); left; left--) {
    text +=
      roll(3) === 0 ? MARKS[roll(MARKS.length)] : WORDS[roll(WORDS.length)];
    const gap = roll(10);
    if (gap < 4) text += ' ';
    else if (gap === 4) text += '. ';
    else if (gap < 7) text += MARKS[roll(MARKS.length)];
  }
  return text;
}

const plain = (value) => JSON.parse(JSON.stringify(value));
const same = (a, b) => isDeepStrictEqual(plain(a), plain(b));
const edited = (text, { from, to, insert }) =>
  text.slice(0, from) + insert + text.slice(to);

/** What an edit gives in a session that started with `text`, or nothing when the session refuses it. */
function live({ Grader }, text, edit) {
  const session = new Grader().createSession();
  session.update(text);
  try {
    return session.apply(edit).result;
  } catch {
    return undefined;
  }
}

/** Takes parts away for as long as `fails` still holds. */
function shrink(text, fails) {
  for (let size = text.length; size >= 1; size = Math.floor(size / 2))
    for (let at = 0; at < text.length; ) {
      const less = text.slice(0, at) + text.slice(at + size);
      if (less.length < text.length && fails(less)) text = less;
      else at += size;
    }
  return text;
}

const problems = new Map();
function report(seed, kind, example, got, wanted) {
  const key = `${kind} ${JSON.stringify(example)}`;
  if (problems.has(key)) return;
  problems.set(key, seed);
  console.error(`seed ${seed}: ${kind} ${JSON.stringify(example)}`);
  console.error(`  got    ${JSON.stringify(got)}`);
  console.error(`  wanted ${JSON.stringify(wanted)}`);
}

function compareText(seed, text) {
  const differs = (t) => !same(ours.grade(t), original.grade(t));
  if (!differs(text)) return;
  const least = shrink(text, differs);
  report(
    seed,
    'grade',
    least,
    ours.grade(least).counts,
    original.grade(least).counts
  );
}

/** An edit as a person, a paste or a deletion makes it. */
function randomEdit(roll, text, texts) {
  const from = roll(text.length + 1);
  const to = Math.min(text.length, from + (roll(3) ? 0 : roll(30)));
  const other = texts[roll(texts.length)];
  const insert = [
    () => other.slice(0, roll(60)),
    () => MARKS[roll(MARKS.length)],
    () => other.slice(0, 1),
    () => (roll(4) ? ' ' : ''),
  ][roll(4)]();
  return { from, to, insert };
}

function compareSession(seed, roll, text, texts) {
  const session = new ours.Grader().createSession();
  session.update(text);
  for (let left = 40; left; left--) {
    const edit = randomEdit(roll, text, texts);
    const before = text;
    text = edited(text, edit);
    let result;
    try {
      ({ result } = session.apply(edit));
    } catch {
      // An edit inside a pair of surrogates. The original has to refuse it too.
      if (live(original, before, edit))
        report(seed, 'refused', { text: before, edit }, 'nothing', 'a result');
      session.update(text);
      continue;
    }
    compareText(seed, text);
    if (same(result, ours.grade(text))) continue;
    const wrong = (t, e) => {
      const now = live(ours, t, e);
      return now !== undefined && !same(now, ours.grade(edited(t, e)));
    };
    if (!wrong(before, edit))
      return report(
        seed,
        'session, only after earlier edits,',
        { text: before, edit },
        result.counts,
        ours.grade(text).counts
      );
    // The text before the edit, in it and after it, and what it puts there.
    const parts = [
      before.slice(0, edit.from),
      before.slice(edit.from, edit.to),
      before.slice(edit.to),
      edit.insert,
    ];
    const toCase = ([left_, cut, right, insert]) => [
      left_ + cut + right,
      { from: left_.length, to: left_.length + cut.length, insert },
    ];
    parts.forEach((part, i) => {
      parts[i] = shrink(part, (less) => wrong(...toCase(parts.with(i, less))));
    });
    const [least, leastEdit] = toCase(parts);
    return report(
      seed,
      'session',
      { text: least, edit: leastEdit },
      live(ours, least, leastEdit).counts,
      ours.grade(edited(least, leastEdit)).counts
    );
  }
}

const real = corpus();
const counts = { seeds: 0, texts: 0, sessions: 0 };
console.log(`Comparing from seed ${first}`);
if (!values.seed) for (const text of real) compareText(first, text);
for (let seed = first; ; seed++) {
  const roll = dice(seed);
  const texts = Array.from({ length: 400 }, () =>
    roll(4) ? jumble(roll) : real[roll(real.length)].slice(0, 400)
  );
  for (const text of texts) compareText(seed, text);
  for (let left = 12; left; left--) {
    const from = roll(texts.length - 12);
    const joined = texts.slice(from, from + 1 + roll(12));
    compareSession(seed, roll, joined.join(roll(2) ? '\n' : ' '), texts);
  }
  counts.seeds += 1;
  counts.texts += texts.length;
  counts.sessions += 12;
  if (values.seed || performance.now() > until || problems.size > 20) break;
}
console.log(
  `${counts.texts} texts and ${counts.sessions} sessions of ${counts.seeds} seeds: ${problems.size} differences`
);
process.exitCode = problems.size ? 1 : 0;

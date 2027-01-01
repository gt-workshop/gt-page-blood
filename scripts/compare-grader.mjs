// Compares the built gt-grader with the original's, which is in TypeScript, on whole texts, on sessions with random
// edits, and on sessions with checks that take time. Each result of a session also has to equal a fresh grade of the same
// text. A difference is cut down to the shortest text that shows it.
//
//   pnpm compare:grader                       the same texts and edits each time
//   SEEDS=new TIMES=10 pnpm compare:grader    ten times as many new ones, see tools/bloodjs/test/seeds.mts
//   SEED=101 pnpm compare:grader              those of a seed that it has named
import { join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import * as original from 'gt-grader-typescript';
import * as originalPlugins from 'gt-grader-typescript/plugins';
import {
  corpus,
  MARKS,
  nearMisses,
  WORDS,
} from '../packages/grader/test/texts.mjs';
import { Chance } from '../tools/bloodjs/test/chance.mts';
import { isGiven, seedsOr } from '../tools/bloodjs/test/seeds.mts';
import { tell } from './again.mjs';
import { compareSlowChecks } from './compare-slow-checks.mjs';

const root = resolve(import.meta.dirname, '..');
const ours = await import(join(root, 'npm/grader/dist/index.js'));
const ourPlugins = await import(join(root, 'npm/grader/dist/plugins.js'));
const seeds = seedsOr(1, 20);

/** Two graders of one version: with the checks that it has by itself, and with those too that somebody has to ask for. */
const graders = ({ Grader }, { adverb, defaultPlugins }) => [
  new Grader(),
  new Grader({ plugins: [...defaultPlugins, adverb()] }),
];
const references = graders(original, originalPlugins);
const pairs = graders(ours, ourPlugins).map((grader, i) => ({
  name: ['usual checks', 'all checks'][i],
  grader,
  reference: references[i],
}));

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
function live(grader, text, edit) {
  const session = grader.createSession();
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

function compareText(seed, text, some = pairs) {
  for (const { name, grader, reference } of some) {
    const differs = (t) => !same(grader.grade(t), reference.grade(t));
    if (!differs(text)) continue;
    const least = shrink(text, differs);
    const [got, wanted] = [grader.grade(least), reference.grade(least)];
    const part = Object.keys(wanted).find((k) => !same(got[k], wanted[k]));
    report(seed, `${part} with the ${name}`, least, got[part], wanted[part]);
  }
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
  const pair = pairs[roll(pairs.length)];
  const { grader, reference } = pair;
  const session = grader.createSession();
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
      if (live(reference, before, edit))
        report(seed, 'refused', { text: before, edit }, 'nothing', 'a result');
      session.update(text);
      continue;
    }
    compareText(seed, text, [pair]);
    if (same(result, grader.grade(text))) continue;
    const wrong = (t, e) => {
      const now = live(grader, t, e);
      return now !== undefined && !same(now, grader.grade(edited(t, e)));
    };
    if (!wrong(before, edit))
      return report(
        seed,
        'session, only after earlier edits,',
        { text: before, edit },
        result.counts,
        grader.grade(text).counts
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
      live(grader, least, leastEdit).counts,
      grader.grade(edited(least, leastEdit)).counts
    );
  }
}

const real = corpus();
const nearMiss = nearMisses(real);
/** Something made up, a few sentences that the checks may say something about, or a part of something real. */
function randomText(roll) {
  if (roll(5) < 2) return jumble(roll);
  if (roll(4) === 0) return real[roll(real.length)].slice(0, 400);
  return Array.from({ length: 1 + roll(3) }, () => nearMiss(roll)).join(' ');
}
const counts = { seeds: 0, texts: 0, sessions: 0 };
if (!isGiven) for (const text of real) compareText(seeds[0], text);
for (const seed of seeds) {
  const chance = new Chance(seed);
  const roll = (sides) => chance.below(sides);
  const texts = Array.from({ length: 400 }, () => randomText(roll));
  for (const text of texts) compareText(seed, text);
  for (let left = 12; left; left--) {
    const from = roll(texts.length - 12);
    const joined = texts.slice(from, from + 1 + roll(12));
    compareSession(seed, roll, joined.join(roll(2) ? '\n' : ' '), texts);
  }
  for (let left = 40; left; left--) {
    const found = await compareSlowChecks([ours, original], roll);
    if (found) report(seed, 'slow checks', found.game, found.got, found.wanted);
  }
  counts.seeds += 1;
  counts.texts += texts.length;
  counts.sessions += 12 + 40;
  if (problems.size > 20) break;
}
console.log(
  `${counts.texts} texts and ${counts.sessions} sessions of ${counts.seeds} seeds: ${problems.size} differences`
);
if (problems.size) {
  const seeds = [...new Set(problems.values())].slice(0, 2);
  const name = 'gt-grader says what its version in TypeScript says';
  const command = `SEED=${seeds} pnpm compare:grader`;
  const path = 'scripts/compare-grader.mjs';
  console.log(tell([{ name, path, line: 1, command }]));
  process.exitCode = 1;
}

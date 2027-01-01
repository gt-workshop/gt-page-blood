// Texts to compare graders with: real ones, and parts to make others of.
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(import.meta.dirname, '../../..');

/** Numbers that are the same for the same seed (mulberry32). */
export function dice(seed) {
  let state = seed;
  return (sides) => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % sides;
  };
}

/** Real texts: the evaluation set, the texts in tests, which hold the hard cases, and our documents. */
export function corpus() {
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

/** The words of the checks: all that are in our lists, and in the code of the original's checks. */
function knownWords() {
  const files = globSync('packages/grader/en/{lexicon,rules/*}.blood', {
    cwd: root,
  }).map((path) => join(root, path));
  files.push(
    fileURLToPath(import.meta.resolve('gt-grader-typescript/plugins'))
  );
  const code = files.sort().map((path) => readFileSync(path, 'utf8'));
  return [...new Set(code.join('\n').match(/[a-z]+(?:['-][a-z]+)*/g))];
}

/**
 * Makes sentences that are close to what the checks look for: each is one of these texts in which some words are left
 * out, added or changed.
 */
export function nearMisses(texts) {
  const sentences = texts.filter((t) => t.length < 200 && t.includes(' '));
  const known = knownWords();
  return (roll) => {
    const one = (list) => list[roll(list.length)];
    const words = one(sentences).split(' ');
    for (let left = 1 + roll(3); left; left--) {
      const word = one(roll(2) ? known : one(sentences).split(' '));
      const at = roll(words.length + 1);
      words.splice(at, roll(3), ...(roll(4) ? [word] : []));
    }
    return words.join(' ');
  };
}

export const WORDS =
  "The the A a I He she It it They We Mr Mrs Ms Dr St No no Fig fig Sec Jr Sr Inc etc approx a.m p.m 10 U.S u.s Ph.D M.Sc e.g i.e vs J K B b x v v1.2 3.14 1,000 1,00 12:30 1/2 1⁄2 ½ .5 1e-5 1e+5 2e5 10⁻³ ² ⁵ 1️⃣ 3⃣ don't don’t rock-'n'-roll well-known co‑op soft­en wo⁠rd P!nk KE!HA Yahoo! naïve café CAFÉ É ß İstanbul ΟΔΟΣ 日本 हिन्दी example.com www.example.com www. http:// https://example.com/a(b)?c=d. ftp:// user@example.com foo.bar+baz@mail.co.uk x.com:8080/path x.ai's foo.js .env ./src ../lib *.ts !== ?. f(...) (?!...) { name? } `code` :dir() ::before #. _foo_ $bar said asked asks added called Lee Van der Berg O'Brien Maria's quietly aloud nothing time Time Eastern Monday morning went was walked plan see for and to in on at by park Street avenue New York London et al plus iv xix ii 1 12 123 1234 20 7".split(
    ' '
  );
export const MARKS = [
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

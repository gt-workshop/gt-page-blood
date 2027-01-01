// The same life with the original and with ours: somebody signs in, changes the settings, opens documents and writes in them,
// while servers and the keychain do as they like. Whenever something happens, both show the same in their windows, in the
// notes, in the popup of the grade and in the document, have asked the same at the same time and keep the same.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  mood,
  pick,
  seed,
  startFrom,
} from '../../../../pangram/test/texts.mjs';
import { Clock } from '../../../test/clock.mjs';
import { troubleIn } from '../../../test/trouble.mjs';
import { LINK, Life, PASSAGE } from './life.mjs';
import { OurComputer } from './ours.mjs';
import { TheirComputer } from './theirs.mjs';
import { Chance, Servers } from './world.mjs';

/** With TIMES there are more of them. */
const LIVES = 20 * Number(process.env.TIMES ?? 1);
const STEPS = 60;
/**
 * What has to come up in them, and how often at least. Mostly it's more than ten times as often. When something is too rare by
 * chance, there are more lives.
 */
const LEAST = {
  'the window Connect Pangram': 5,
  'the window Pangram Settings': 5,
  passages: 3,
  'places to check': 5,
  'a list of passages': 1,
};
const LEAST_PROBLEMS = 4;
const MOST_LIVES = 5 * LIVES;

test('the same happens in both', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'pangram-'));
  t.after(() => rmSync(directory, { recursive: true }));
  const clock = new Clock(t);
  const trouble = troubleIn(t);
  const seen = new Map();
  const count = (what) => seen.set(what, (seen.get(what) ?? 0) + 1);
  const problems = () =>
    [...seen.keys()].filter((what) => what.startsWith('“')).length;
  const isComplete = () =>
    problems() >= LEAST_PROBLEMS &&
    Object.entries(LEAST).every(([what, least]) => seen.get(what) >= least);
  let i = 0;
  for (; i < LIVES || (i < MOST_LIVES && !isComplete()); i++) {
    const own = i ? ((seed + i * 7919) % 2147483646) + 1 : seed;
    startFrom(own);
    clock.clear();
    const life = await begin(t, clock, directory, (html) => {
      for (const what of kinds(html)) count(what);
    });
    try {
      for (let n = 0; n < STEPS; n++)
        await Promise.race([life.step(), trouble]);
    } catch (problem) {
      const path = life.path.join(', ');
      throw new Error(`SEED=${own}: ${path}`, { cause: problem });
    }
  }
  const often = Object.keys(LEAST).map((what) => `${what}: ${seen.get(what)}`);
  t.diagnostic(`${i} lives with ${i * STEPS} steps`);
  t.diagnostic([...often, `problems: ${problems()}`].join(', '));
  assert.ok(isComplete(), 'everything has come up');
});

async function begin(t, clock, directory, saw) {
  mood.calm = pick([2, 5, 20, 40]);
  const keychain = { noReading: false, noWriting: false };
  const [servers, chance] = [new Servers(), new Chance()];
  const [toTheirs, toOurs] = [servers.line(clock), servers.line(clock)];
  chance.mock(t);
  const theirs = new TheirComputer(directory, keychain);
  const { asked, waiting } = toTheirs;
  Object.assign(theirs, { asked, waiting });
  const ours = await OurComputer.make(clock, toOurs, keychain, chance.line());
  t.mock.method(globalThis, 'fetch', (url, options) => {
    if (url === '/pangram') return theirs.ask(options);
    // Only ours says that it doesn't tell where it comes from.
    return (options.referrerPolicy ? toOurs : toTheirs).fetch(url, options);
  });
  theirs.start('x');
  ours.start('x');
  return new Life(clock, keychain, theirs, ours, saw);
}

/** What there is to see: a window, a problem, and how far the check of the document is. */
function* kinds(html) {
  const [, window] = /<h2[^>]*>([^<]*Pangram[^<]*)/.exec(html) ?? [];
  if (window) yield `the window ${window}`;
  const [, problem] = /role="alert"[^>]*>([^<]*)/.exec(html) ?? [];
  if (problem) yield `“${problem}”`;
  if (html.includes(PASSAGE)) yield 'passages';
  if (html.includes(LINK)) yield 'a list of passages';
  const [checking] = /note-checking"[^]*?<\/div>/.exec(html) ?? [];
  if (checking)
    yield checking.includes('note-advice')
      ? 'places to check'
      : 'a first check';
}

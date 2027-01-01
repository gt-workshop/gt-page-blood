// The same life with the original and with ours: somebody signs in to GitHub, chooses repositories, branches and pull
// requests, opens files, writes in them and sends them back, while GitHub does as it likes. Whenever something happens, both
// show the same, have asked the same at the same time and keep the same.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gtPageClientId } from '../../../../apps/desktop/src/githubDevice.ts';
import { random, seed } from '../../../github/test/random.mjs';
import { Clock } from '../../test/clock.mjs';
import { troubleIn } from '../../test/trouble.mjs';
import { Life } from './life.mjs';
import { OurComputer } from './ours.mjs';
import { TheirComputer } from './theirs.mjs';
import { GitHub, Names } from './world.mjs';

/** With TIMES there are more of them, and SHOW says what there was to see. */
const LIVES = 6 * Number(process.env.TIMES ?? 1);
const STEPS = 80;

test('the same happens in both', async (t) => {
  const clock = new Clock(t);
  const begun = clock.now;
  const trouble = troubleIn(t);
  const seen = new Map();
  for (let i = 0; i < LIVES; i++) {
    const own = i ? seed + i * 7919 : seed;
    clock.clear();
    // Names are made from the time, so that a life is the same whenever it comes.
    clock.now = begun;
    const life = begin(t, clock, own, (html, asked) => {
      for (const what of [...kinds(html), ...deeds(asked)])
        seen.set(what, (seen.get(what) ?? 0) + 1);
    });
    try {
      await Promise.race([life.start(), trouble]);
      for (let n = 0; n < STEPS; n++)
        await Promise.race([life.step(), trouble]);
    } catch (problem) {
      const path = life.path.join(', ');
      throw new Error(`SEED=${own}: ${path}`, { cause: problem });
    } finally {
      life.end();
    }
  }
  if (process.env.SHOW)
    console.log([...seen].map(([what, n]) => `${n} ${what}`).join('\n'));
  assert.ok(seen.size > 10);
  t.diagnostic(`${LIVES} lives with ${LIVES * STEPS} steps`);
});

function begin(t, clock, own, saw) {
  const r = random(own);
  const calm = r.pick([1, 1, 0.98, 0.9]);
  const [forTheirs, forOurs] = [0, 1].map(
    () => new GitHub(own, clock, { calm, enters: 0.8 })
  );
  const documents = ['First', 'Second'].map((title, i) => ({
    formatVersion: 4,
    id: `document-${i}`,
    title,
    content: {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: title }] },
      ],
    },
    createdAt: i,
    updatedAt: i,
  }));
  // Some builds have a GitHub App of their own.
  const app = own % 3 ? gtPageClientId : 'Iv1.public-test';
  const theirs = new TheirComputer(app, forTheirs, new Names(clock), documents);
  const ours = new OurComputer(
    app,
    clock,
    forOurs,
    new Names(clock),
    documents
  );
  t.mock.method(globalThis, 'fetch', (url, options) => {
    if (url.startsWith('/')) return theirs.ask(url, options);
    // Only ours gives its headers as a list.
    const isOurs = Array.isArray(options.headers);
    return (isOurs ? forOurs : forTheirs).fetch(url, options);
  });
  return new Life({ r, clock, theirs, ours, saw });
}

/** What GitHub was asked to change. */
const DEEDS = {
  'a commit of one file': /^PUT .*\/contents\//,
  'a push': /^PATCH .*\/git\/refs\//,
  'a branch': /^POST .*\/git\/refs$/,
  'a pull request': /^POST .*\/pulls$/,
};
function* deeds(asked) {
  for (const { what } of asked)
    for (const [name, is] of Object.entries(DEEDS))
      if (is.test(what)) yield name;
}
/** What there is to see: a window, and what went wrong. */
function* kinds(html) {
  const [, title] = /<dialog[^]*?<h2[^>]*>([^<]*)/.exec(html) ?? [];
  if (title) yield `the window “${title.replace(/#\d+/, '#')}”`;
  if (!html.includes(' role="alert"')) return;
  for (const [, , said] of html.matchAll(
    /<(\w+)[^>]* role="alert"[^>]*>([^]*?)<\/\1>/g
  )) {
    const problem = said
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (problem) yield `“${problem}”`;
  }
}

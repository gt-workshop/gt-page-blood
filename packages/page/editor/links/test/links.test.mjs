// Addresses, and links in random documents, beside the original: what becomes a link while someone types, what the
// commands for links do, and the window beside a link. A native program answers all of it once more.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { autoLinkHref } from '../../../../../apps/page/src/editor/autolink.ts';
import { linkAddress } from '../../../../../apps/page/src/editor/links.ts';
import { Chance, seed } from '../../../../doc/test/random.mjs';
import { both } from '../../../../library/test/both.mjs';
import { plain } from '../../test/markup.mjs';
import { address } from './addresses.mjs';
import { randomSession, replay } from './sessions.mjs';
import { packages, source } from './source.mjs';
import { randomVisit } from './visits.mjs';

const [ask, askNatively] = await both(source, packages);
const TIMES = Number(process.env.TIMES ?? 1);

/** Runs something many times, where each run has a seed of its own, which a failure tells. */
function runs(name, often, compare) {
  test(name, async () => {
    for (let i = 0; i < often * TIMES; i++) {
      const own = (seed + i * 7919) >>> 0;
      await compare(new Chance(own), `SEED=${own}`);
    }
  });
}

runs('what counts as an address', 4000, (c, where) => {
  const text = address(c);
  const shown = `${where} ${JSON.stringify(text)}`;
  // Browsers refuse some names of servers in other scripts, and our own reader of addresses lets them through.
  const native = !/[^\0-\x7f]/.test(text);
  ask(['href', text], autoLinkHref(text), shown, native);
  const markdown = c.is(0.5);
  const prior = c.is(0.2) ? text.trim() : '';
  ask(['address', text, `${markdown}`, prior], linkAddress(text, markdown, prior), shown, native);
});

runs('links in an editor', 400, (c, where) => {
  const session = randomSession(c);
  ask(['session', ...session.map((part) => JSON.stringify(part))], replay(...session), `${where} ${JSON.stringify(session)}`);
});

/** The same markup, whoever wrote it. */
const tidy = (html) =>
  plain(html)
    .replace(/ (id|for)="[^"]*"/g, ' $1')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/<!-- -->/g, '');
const tidied = (seen) => seen.map((step) => ({ ...step, html: tidy(step.html) }));

runs('the window beside a link', 300, async (c, where) => {
  const { visit, seen } = await randomVisit(c);
  ask(['visit', ...visit.map((part) => JSON.stringify(part))], tidied(seen), `${where} ${JSON.stringify(visit)}`, true, tidied);
});

test('a native program gives the same answers', askNatively);

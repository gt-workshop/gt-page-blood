// Addresses, and links in random documents, beside the original: what becomes a link while someone types, what the
// commands for links do, and the window beside a link. A native program answers all of it once more.
import { test } from 'node:test';
import { autoLinkHref } from '../../../../../apps/page/src/editor/autolink.ts';
import { linkAddress } from '../../../../../apps/page/src/editor/links.ts';
import { Chance, seed } from '../../../../doc/test/random.mjs';
import { both } from '../../../../library/test/both.mjs';
import { plain } from '../../../test/html.mjs';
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
  ask(['href', text], autoLinkHref(text), shown);
  const markdown = c.is(0.5);
  const prior = c.is(0.2) ? text.trim() : '';
  ask(
    ['address', text, `${markdown}`, prior],
    linkAddress(text, markdown, prior),
    shown
  );
});

runs('links in an editor', 400, (c, where) => {
  const session = randomSession(c);
  ask(
    ['session', ...session.map((part) => JSON.stringify(part))],
    replay(...session),
    `${where} ${JSON.stringify(session)}`
  );
});

/** What can be compared. Nobody sees that the document has the focus when a field takes it at once. */
const inPlain = (seen) =>
  seen.map(({ html, asks, ...step }) => ({
    ...step,
    html: plain(html),
    asks: asks.filter(
      (one, i) => one !== 'focus document' || !asks.includes('focus field', i)
    ),
  }));

runs('the window beside a link', 300, async (c, where) => {
  const { visit, seen } = await randomVisit(c);
  ask(
    ['visit', ...visit.map((part) => JSON.stringify(part))],
    inPlain(seen),
    `${where} ${JSON.stringify(visit)}`,
    true,
    inPlain
  );
});

test('a native program gives the same answers', askNatively);

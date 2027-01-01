// Addresses, and links in random documents, beside the original: what becomes a link while someone types, and what the
// commands for links do. A native program answers all of it once more.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { autoLinkHref } from '../../../../../apps/page/src/editor/autolink.ts';
import { linkAddress } from '../../../../../apps/page/src/editor/links.ts';
import { Chance, seed } from '../../../../doc/test/random.mjs';
import { both } from '../../../../library/test/both.mjs';
import { address } from './addresses.mjs';
import { randomSession, replay } from './sessions.mjs';
import { packages, source } from './source.mjs';

const [ask, askNatively] = await both(source, packages);
const TIMES = Number(process.env.TIMES ?? 1);

/** Runs something many times, where each run has a seed of its own, which a failure tells. */
function runs(name, often, compare) {
  test(name, () => {
    for (let i = 0; i < often * TIMES; i++) {
      const own = (seed + i * 7919) >>> 0;
      compare(new Chance(own), `SEED=${own}`);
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

test('a native program gives the same answers', askNatively);

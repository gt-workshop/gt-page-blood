/** The rules for addresses lead to the same place as the function in Blood that answers the rest of them. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { answerAddress } from '#blood/site/site.js';
import { dist } from '../build/folders.ts';
import { answers } from '../page/answers.ts';
import { find, type Config } from '../serve/routes.ts';

const config = JSON.parse(
  readFileSync(join(dist, 'page/config.json'), 'utf8')
) as Config;
/** Vercel makes one slash out of two, so a rule keeps the way that it was written. */
const spelled = (address: string) =>
  address.replace(/^\/https:\/{1,2}/, '/https://');
const ask = (address: string) => {
  const [, path, search] = /^([^?]*)(.*)$/.exec(address)!;
  return {
    found: find(
      config,
      { path: path!, search: search!, headers: {} },
      () => false
    ),
    answer: answerAddress(path!, search!),
  };
};

test('a rule that redirects knows the way', () => {
  let redirects = 0;
  const addresses = answers
    .filter(
      ({ method, path }) => !method && !/^\/(?:download|updates)/.test(path)
    )
    .map(({ path }) => path);
  for (const address of addresses) {
    const { found, answer } = ask(address);
    if (found.status !== 307) continue;
    redirects++;
    assert.equal(answer.status, 307, address);
    // Another slash too many can go at the next address.
    const next = ask(found.headers.Location!);
    const last = next.found.headers.Location ?? found.headers.Location!;
    assert.equal(spelled(last), answer.headers[0]![1], address);
  }
  assert.ok(redirects > 15);
});

test('the editor opens at the addresses that the function calls tidy', () => {
  for (const address of [
    '/https://github.com/a/b.md',
    '/https:/github.com/a/b.md',
    '/https://docs.google.com/document/d/abc/edit?tab=t.0',
    '/https://github.com',
  ]) {
    const { found } = ask(address);
    assert.match(JSON.stringify(found.what ?? ''), /""/, address);
    assert.equal(found.status, 200, address);
  }
});

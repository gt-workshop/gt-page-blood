/** The built website as a visitor gets it. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { dist, root } from '../build/folders.ts';
import { Built, serve } from '../serve/server.ts';

const built = new Built(join(dist, 'page'));
const server = serve(() => built);
await new Promise<void>((ready) => server.listen(0, 'localhost', ready));
after(() => server.close());
const { port } = server.address() as AddressInfo;
const get = (path: string, headers?: Record<string, string>) =>
  fetch(`http://localhost:${port}${path}`, { headers, redirect: 'manual' });
const html = async (path: string) => {
  const answer = await get(path);
  assert.equal(answer.status, 200, path);
  return answer.text();
};
/** The scripts and styles that a page asks for right away. */
const linked = (page: string) =>
  Array.from(
    page.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g),
    (found) => found[1]!
  );
const client = JSON.parse(
  readFileSync(join(root, 'apps/page/public/oauth/client.json'), 'utf8')
) as Record<
  | 'client_id'
  | 'client_name'
  | 'client_uri'
  | 'logo_uri'
  | 'policy_uri'
  | 'tos_uri',
  string
>;
const pathOf = (address: string) => new URL(address).pathname;

test('the public OAuth identity leads to its logo, its page and the policies', async () => {
  const page = await html(pathOf(client.client_uri));
  for (const name of [
    client.client_name,
    'Google Docs',
    'Pangram',
    'ChatGPT',
    'GitHub',
  ])
    assert.ok(page.includes(name), name);
  for (const policy of [client.policy_uri, client.tos_uri]) {
    assert.ok(page.includes(`href="${pathOf(policy)}"`));
    await html(pathOf(policy));
  }
  const identity = await get(pathOf(client.client_id));
  assert.equal(identity.headers.get('content-type'), 'application/json');
  assert.deepEqual(await identity.json(), client);
  const logo = await get(pathOf(client.logo_uri));
  const png = Buffer.from(await logo.arrayBuffer());
  assert.equal(png.toString('ascii', 1, 4), 'PNG');
  assert.equal(png.readUInt32BE(16), png.readUInt32BE(20));
  assert.ok(png.length < 1_000_000);
});

test('the editor loads nothing of the legal pages, and they load nothing of the editor', async () => {
  const editor = await html('/');
  const files = linked(editor);
  assert.ok(files.length);
  const texts = [editor];
  for (const file of files) texts.push(await (await get(file)).text());
  const terms = await html('/legal/terms');
  const opening = /<p>([^<]{40,})/.exec(terms)![1]!;
  for (const text of texts) {
    assert.ok(!text.includes('legal-document-shell'));
    assert.ok(!text.includes(opening.slice(0, 40)));
  }
  for (const path of ['/legal', '/legal/terms', '/legal/privacy']) {
    const page = await html(path);
    for (const file of linked(page)) assert.ok(!files.includes(file), file);
  }
});

test('the editor loads nothing for the colors of code before there is some', async () => {
  const files = linked(await html('/'));
  const texts = await Promise.all(
    files.map(async (file) => (await get(file)).text())
  );
  const text = texts.join('\n');
  const worker = /highlight\.web\.serve\.worker-[\w-]+\.js/.exec(text)![0];
  assert.ok(!files.some((file) => file.endsWith(worker)));
  assert.equal((await get(`/assets/${worker}`)).status, 200);
  // Only whoever finds the colors knows the names of all languages.
  assert.ok(!text.includes('emacs-lisp'));
  const folder = /\/assets\/grammars-\w+/.exec(text)![0];
  const grammar = await get(`${folder}/emacs-lisp.json`);
  assert.match(grammar.headers.get('cache-control')!, /immutable/);
  assert.ok(Object.keys((await grammar.json()) as object).length);
  assert.match(await (await get(`${folder}/LICENSE`)).text(), /shikijs\/shiki/);
});

test('safe mode shows from the first screen on', async () => {
  const mac = { 'user-agent': 'Macintosh; Mac OS X' };
  for (const path of ['/?safe=1', '/?safe']) {
    const page = await (await get(path, mac)).text();
    assert.match(page, /class="workspace opening" data-safe="true"/, path);
    assert.match(page, /Download for macOS/, path);
  }
  assert.doesNotMatch(await html('/?safer=1'), /data-safe/);
});

test('files with a name of their own are kept forever, and pages are asked for again', async () => {
  const page = await html('/');
  const file = /"(\/assets\/[^"]+\.js)"/.exec(page)![1]!;
  const script = await get(file, { 'accept-encoding': 'br' });
  assert.equal(
    script.headers.get('cache-control'),
    'public, max-age=31536000, immutable'
  );
  assert.equal(script.headers.get('content-encoding'), 'br');
  const first = await get('/legal');
  assert.match(first.headers.get('cache-control')!, /max-age=0/);
  const tag = first.headers.get('etag')!;
  assert.equal((await get('/legal', { 'if-none-match': tag })).status, 304);
  const lost = await get('/nope');
  assert.equal(lost.status, 404);
  assert.match(await lost.text(), /Not Found/);
});

test('whoever keeps a page knows that it differs by browser', async () => {
  for (const path of ['/', '/legal', '/connections']) {
    const names = (await get(path)).headers.get('vary')!.toLowerCase();
    assert.match(names, /user-agent/, path);
  }
  const mac = await get('/legal', { 'user-agent': 'Macintosh; Mac OS X' });
  assert.match(await mac.text(), /Download for macOS/);
  const phone = await get('/legal', { 'user-agent': 'iPhone; Mac OS X' });
  assert.match(await phone.text(), /Download GT Page/);
});

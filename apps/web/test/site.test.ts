/** The built website as a visitor gets it. */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { dist, root } from '../build/folders.ts';
import { visit } from './visit.ts';

const { get, read: html } = await visit('page');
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

/** All scripts of a built website, the ones that load later too. */
const scriptsOf = (site: string) => {
  const folder = join(dist, site, 'static/assets');
  return readdirSync(folder)
    .filter((name) => name.endsWith('.js'))
    .map((name) => readFileSync(join(folder, name), 'utf8'))
    .join('\n');
};

test('the website has nothing of the accounts that only the app has', () => {
  const [app, website] = [scriptsOf('app'), scriptsOf('page')];
  for (const text of [
    'https://github.com/login/device',
    'Reconnect GitHub in the Library.',
    'Review and push',
    'https://auth.openai.com',
    'https://api.openai.com',
    'https://mcp.pangram.com',
  ]) {
    assert.ok(app.includes(text), `the app has “${text}”`);
    assert.ok(!website.includes(text), `the website has no “${text}”`);
  }
});

test('a page can be drawn after one request', async () => {
  for (const path of ['/', '/legal', '/downloads', '/404.html'])
    assert.doesNotMatch(await html(path), /rel="stylesheet"/, path);
});

test('safe mode shows from the first screen on', async () => {
  const mac = { 'user-agent': 'Macintosh; Mac OS X' };
  for (const path of ['/?safe=1', '/?safe']) {
    const page = await (await get(path, mac)).text();
    assert.match(page, /class="workspace opening" data-safe="true"/, path);
    assert.match(page, /Download for macOS/, path);
  }
  assert.doesNotMatch(await html('/?safer=1'), /data-safe=/);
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

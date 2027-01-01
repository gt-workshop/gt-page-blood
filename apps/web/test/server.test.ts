/** The function that answers what no file does, with files and a network of its own. */
import assert from 'node:assert/strict';
import { createServer, request, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  mkdtempSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { find } from '#blood/installers/installers.js';
import { downloadAddress } from '#blood/site/site.js';
import { bundleServer } from '../build/scripts.ts';

const FILES = {
  macos: 'GT-Page-macOS.dmg',
  windows: 'GT-Page-Windows.exe',
  'linux-x64': 'GT-Page-Linux-x64.AppImage',
  'linux-arm64': 'GT-Page-Linux-arm64.AppImage',
  'linux-x64-deb': 'GT-Page-Linux-x64.deb',
  'linux-arm64-deb': 'GT-Page-Linux-arm64.deb',
};
for (const name of Object.keys(process.env))
  if (/^GT_PAGE_.*_DOWNLOAD_URL$/.test(name)) delete process.env[name];

const folder = mkdtempSync(join(tmpdir(), 'gt-page-web-'));
const program = join(folder, 'server.mjs');
writeFileSync(
  program,
  await bundleServer('page/server.ts', {
    constants: { BUILT: folder },
    minify: true,
  })
);
const { default: handle } = (await import(pathToFileURL(program).href)) as {
  default: Parameters<typeof createServer>[1];
};
const server = createServer(handle);
await new Promise<void>((ready) => server.listen(0, 'localhost', ready));
const { port } = server.address() as AddressInfo;
after(() => {
  server.close();
  rmSync(folder, { recursive: true });
});

type Sent = { method?: string; headers?: object; body?: string };
/** Asks without changing the address, as `fetch` would. */
const ask = (path: string, { method = 'GET', headers, body }: Sent = {}) =>
  new Promise<{ status?: number; text: string } & IncomingMessage>(
    (done, fail) => {
      request(
        {
          host: 'localhost',
          port,
          path,
          method,
          headers: { ...headers },
        },
        (answer) => {
          let text = '';
          answer.setEncoding('utf8').on('data', (part) => (text += part));
          answer.on('end', () =>
            done(Object.assign(answer, { status: answer.statusCode, text }))
          );
        }
      )
        .on('error', fail)
        .end(body);
    }
  );
const placeOf = async (path: string, sent?: Sent) => {
  const answer = await ask(path, sent);
  assert.equal(answer.status, 302);
  assert.equal(answer.headers['cache-control'], 'no-store');
  return answer.headers.location;
};

test('only finished files that were built here go to browsers on this machine', async () => {
  const mac =
    downloadAddress(find('macos')) + '&file=other&url=https://example.org';
  const file = join(folder, FILES.macos);
  assert.equal(await placeOf(mac), '/downloads');
  writeFileSync(file + '.partial', 'other');
  assert.equal(await placeOf(mac), '/downloads');
  if (process.platform !== 'win32') {
    symlinkSync(file + '.partial', file);
    assert.equal(await placeOf(mac), '/downloads');
    unlinkSync(file);
  }
  writeFileSync(file, '');
  assert.equal(await placeOf(mac), '/downloads');

  for (const [name, file] of Object.entries(FILES)) {
    writeFileSync(join(folder, file), 'data of ' + file);
    const address = downloadAddress(find(name));
    const head = await ask(address, { method: 'HEAD' });
    assert.equal(head.text, '');
    const answer = await ask(name === 'macos' ? mac : address);
    for (const { status, headers } of [head, answer]) {
      assert.equal(status, 200);
      assert.equal(headers['content-length'], String(8 + file.length));
      assert.equal(
        headers['content-disposition'],
        `attachment; filename="${file}"`
      );
    }
    assert.equal(answer.text, 'data of ' + file);
    for (const headers of [
      { host: 'gt.page' },
      { 'x-forwarded-for': '203.0.113.1' },
      { 'x-forwarded-proto': 'https', host: 'gt.page' },
    ])
      assert.equal(await placeOf(address, { headers }), '/downloads');
  }
  const answer = await ask(mac);
  assert.equal(answer.headers['content-type'], 'application/x-apple-diskimage');
});

test('a setting says where an installer and its updates are', async () => {
  const release = 'https://downloads.gt.page/GT-Page.dmg';
  process.env.GT_PAGE_MACOS_DOWNLOAD_URL = release;
  try {
    const headers = {
      'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
    };
    assert.equal(await placeOf('/download', { headers }), release);
    assert.equal(
      await placeOf('/updates/latest-mac.yml'),
      'https://downloads.gt.page/latest-mac.yml'
    );
  } finally {
    delete process.env.GT_PAGE_MACOS_DOWNLOAD_URL;
  }
  assert.equal((await ask('/updates/latest-mac.yml')).status, 404);
});

test('a request that is too long gets an answer, and so does the next one', async () => {
  const sent = {
    method: 'POST',
    headers: {
      origin: `http://localhost:${port}`,
      'content-type': 'application/json',
    },
  };
  const body = JSON.stringify({ url: 'x'.repeat(2_000_000) });
  assert.equal((await ask('/markdown', { ...sent, body })).status, 400);
  const short = JSON.stringify({ url: 'https://127.0.0.1/a.md' });
  assert.equal((await ask('/markdown', { ...sent, body: short })).status, 400);
});

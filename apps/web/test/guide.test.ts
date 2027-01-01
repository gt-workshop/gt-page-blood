/**
 * A click on a link to an installer opens a guide and begins the download.
 * That ends all other requests of a page in Firefox and Safari, so the guide
 * has to be there first.
 */
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import type { Page } from 'playwright-core';
import { bundle, embed } from '../build/scripts.ts';
import { everywhere } from './everywhere.ts';

const ART = '/art.svg';
const options = {
  constants: { ART, INSTALLERS: ['windows'] },
  minify: true,
};
const own = { guide: 'page/guide.ts' };
const { files, scripts } = await bundle(own, options);
const code = await embed('page/downloads.ts', own, scripts, options);

/** The files of a page with the link that is at the top of pages, and one from the list. */
const site: Record<string, { contentType: string; body: string }> = {
  '/': {
    contentType: 'text/html',
    body: `
      <a class="download-page" href="/download?platform=windows" target="_blank">Get the app</a>
      <a href="/download?platform=windows">Windows</a>
      <script type="module">${code}</script>`,
  },
  [ART]: {
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"/>',
  },
};
for (const [address, content] of files)
  site[address] = { contentType: 'text/javascript', body: String(content) };

/**
 * Opens that page. Its guide takes a while, or never comes. Gives the downloads that begin. It comes from a server, because a
 * browser has no cache while Playwright answers what it asks for.
 */
async function open(page: Page, hasGuide: boolean) {
  const begun: string[] = [];
  const server = createServer(async (request, response) => {
    const { pathname, search } = new URL(request.url!, 'http://localhost');
    if (pathname === '/download') {
      begun.push(search);
      return response.writeHead(204).end();
    }
    if (pathname !== '/') await new Promise((done) => setTimeout(done, 300));
    const file = pathname === '/' || hasGuide ? site[pathname] : undefined;
    if (!file) return response.destroy();
    response.setHeader('content-type', file.contentType).end(file.body);
  });
  // Nobody has to close it.
  server.listen(0, 'localhost').unref();
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  await page.goto(`http://localhost:${port}/`);
  return begun;
}
const until = async (isSo: () => boolean) => {
  for (let left = 500; !isSo(); left--) {
    assert.ok(left, 'It never came');
    await new Promise((done) => setTimeout(done, 20));
  }
};

test('the download begins once the guide is there with its picture', () =>
  everywhere(async (newPage, engine) => {
    const page = await newPage();
    const begun = await open(page, true);
    await page.click('text=Windows');
    await until(() => begun.length > 0);
    const guide = page.getByRole('dialog', {
      name: 'Install GT Page on Windows',
    });
    assert.ok(await guide.isVisible(), engine);
    const width = await guide
      .locator('img')
      .evaluate((one: HTMLImageElement) => one.naturalWidth);
    assert.equal(width, 20, engine);

    await page.getByRole('button', { name: 'Done' }).click();
    await guide.waitFor({ state: 'hidden' });
    await page.click('text=Windows');
    await guide.waitFor();
    await until(() => begun.length > 1);
    assert.deepEqual(begun, ['?platform=windows', '?platform=windows'], engine);
  }));

test('the download begins without a guide that can’t be loaded', () =>
  everywhere(async (newPage) => {
    const page = await newPage();
    const begun = await open(page, false);
    await page.click('text=Windows');
    await until(() => begun.length > 0);
  }));

test('the browser itself follows the link at the top of a page, in another tab', () =>
  everywhere(async (newPage, engine) => {
    const page = await newPage();
    const begun = await open(page, true);
    await page.evaluate(() =>
      addEventListener('click', (event) => {
        document.title = event.defaultPrevented ? 'stopped' : 'followed';
        event.preventDefault();
      })
    );
    await page.click('text=Get the app');
    await page.getByRole('link', { name: 'View all downloads' }).waitFor();
    assert.equal(await page.title(), 'followed', engine);
    await page.waitForTimeout(100);
    assert.deepEqual(begun, [], engine);
  }));

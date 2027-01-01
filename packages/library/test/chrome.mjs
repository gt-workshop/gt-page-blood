// A page in Chrome with our code and the original's, and a server for it.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { after } from 'node:test';
import { CHROME, playwright } from '../../../tools/bloodjs/test/chrome.mts';
import { root } from './program.mjs';

const esbuild = createRequire(join(root, 'apps/desktop/package.json'))(
  'esbuild'
);

const types = { js: 'text/javascript', svg: 'image/svg+xml' };

/**
 * A site whose page has TypeScript that exports what it needs from the original's `src` folder, as `original`, and the
 * JavaScript in a folder of ours, whose `demo.js` it has as `ours`. `more` is what it gets from other addresses there.
 * Gives the site's address, which lasts until the tests are done.
 */
export async function site(original, ours, more = {}) {
  const bundle = await esbuild.build({
    stdin: {
      contents: original,
      resolveDir: join(root, 'apps/page/src'),
      loader: 'ts',
    },
    bundle: true,
    format: 'esm',
    write: false,
    nodePaths: [join(root, 'apps/page/node_modules')],
  });
  const files = {
    ...more,
    '/': `<!doctype html><script type=module>
      ${ours ? `import * as ours from '/demo.js';` : 'const ours = {};'}
      import * as original from '/original.js';
      Object.assign(window, { ours, original });
    </script>`,
    '/original.js': bundle.outputFiles[0].text,
  };
  const server = createServer(async (request, response) => {
    const { url } = request;
    const text =
      files[url] ??
      (ours && (await readFile(join(ours, url)).catch(() => undefined)));
    const type = types[url.split('.').at(-1)] ?? 'text/html';
    response.setHeader('content-type', `${type}; charset=utf-8`);
    response.writeHead(text === undefined ? 404 : 200).end(text);
  });
  await new Promise((done) => server.listen(0, 'localhost', done));
  after(() => server.close());
  return `http://localhost:${server.address().port}`;
}

/** Opens the page of a site in a new tab. */
export async function visit(context, address) {
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  page.on('pageerror', (error) => console.error(error));
  await page.goto(address);
  await page.waitForFunction(() => window.original);
  return page;
}

/** A browser with such a site. It opens the page for a person who was never here, or in another tab of the same person. */
export async function chrome(original, ours, more) {
  const address = `${await site(original, ours, more)}/`;
  const browser = await playwright.chromium.launch({ executablePath: CHROME });
  after(() => browser.close());
  const tab = (context) => visit(context, address);
  return {
    address,
    tab,
    open: async () => tab(await browser.newContext()),
  };
}

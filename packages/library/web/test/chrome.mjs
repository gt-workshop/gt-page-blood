// A page in Chrome with our code and the original's, and a server for it.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { after } from 'node:test';
import { root } from '../../test/program.mjs';

const require = createRequire(join(root, 'apps/desktop/package.json'));
const { chromium } = require('playwright-core');
const esbuild = require('esbuild');

const types = { js: 'text/javascript', svg: 'image/svg+xml' };

/**
 * TypeScript that exports what the page needs from the original's `src` folder, which it finds as `original`, a folder
 * with our JavaScript, whose `demo.js` it finds as `ours`, and the texts that it gets from other addresses of its site.
 * Gives a function that opens the page in a browser that was never used.
 */
export async function chrome(original, ours, more = {}) {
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
  const address = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch({ channel: 'chrome' });
  after(async () => {
    await browser.close();
    server.close();
  });

  /** Another tab of the same person, or a person who was never here. */
  async function tab(context) {
    const page = await context.newPage();
    page.setDefaultTimeout(10_000);
    page.on('pageerror', (error) => console.error(error));
    await page.goto(address);
    await page.waitForFunction(() => window.original);
    return page;
  }
  return {
    address,
    tab,
    open: async () => tab(await browser.newContext()),
  };
}

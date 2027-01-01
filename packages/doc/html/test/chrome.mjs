// A page in Chrome with our code and the original's. What it does there is in the folder `page`.
import { createRequire } from 'node:module';
import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import { after } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from '../../../../tools/bloodjs/test/build.mjs';
import { program, uses } from './program.mjs';

const root = fileURLToPath(new URL('../../../..', import.meta.url));
const require = createRequire(join(root, 'apps/desktop/package.json'));
const { chromium } = require('playwright-core');
const esbuild = require('esbuild');
const app = realpathSync(join(root, 'apps/page'));

/** Opens the page. Its `checks` has what `page/checks.mjs` exports. */
export async function open() {
  const { folder } = await build(program, uses);
  const bundle = await esbuild.build({
    stdin: {
      contents: `export * from './checks.mjs';`,
      resolveDir: fileURLToPath(new URL('page', import.meta.url)),
    },
    alias: {
      'ours/fast': join(folder, 'demo.js'),
      'ours/checked': join(folder, '../checked/demo.js'),
      'original/schema': join(app, 'src/editor/schema.ts'),
    },
    nodePaths: [join(app, 'node_modules')],
    bundle: true,
    format: 'iife',
    globalName: 'checks',
    write: false,
  });
  const browser = await chromium.launch({ channel: 'chrome' });
  after(() => browser.close());
  const page = await browser.newPage();
  page.on('pageerror', (error) => console.error(error));
  await page.setContent('<!doctype html><title>Checks</title>');
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  return page;
}

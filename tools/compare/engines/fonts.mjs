// The fonts of the new version on Linux, which moves the edges of letters onto pixels.
import { globSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const folder = fileURLToPath(
  new URL('../../../apps/page/public/fonts', import.meta.url)
);
const PART = /\/fonts\/(\w+)-latin-[^/]+\.woff2$/;

/**
 * How far Linux moves them depends on what else their font has, and the new version first loads only parts of its fonts. So
 * it gets the whole ones there. That their parts look the same is tested in `apps/web/test/fonts.test.ts`.
 */
export async function bringWholeFonts(context) {
  if (process.platform !== 'linux') return;
  await context.route(PART, (route) => {
    const [, name] = PART.exec(route.request().url());
    const [file] = globSync(`${name}-s.*.woff2`, { cwd: folder });
    return route.fulfill({ path: join(folder, file) });
  });
  // One button has a font with only its three letters.
  await context.addInitScript(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync('.toolbar .mdx-insert { font-family: var(--mono); }');
    document.adoptedStyleSheets = [sheet];
  });
}

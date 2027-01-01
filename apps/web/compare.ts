/**
 * Compares a built site with the original in Chrome: everything that is on a
 * page, and every pixel, at several widths, light and dark. What the servers
 * answer to other requests has to be the same too.
 *
 *   node compare.ts page           all of gt.page
 *   node compare.ts page /legal    only addresses that start so
 *
 * The original has to run already: `pnpm build:web && pnpm preview` serves
 * gt.page, `pnpm build:docs && pnpm preview:docs` the docs. What differs ends
 * up in `dist/compare`.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { dist } from './build/folders.ts';
import { compareAnswers } from './compare/answers.ts';
import type { Look, Looks } from './compare/looks.ts';
import { difference } from './compare/pixels.ts';
import { tree } from './compare/tree.ts';
import { Built, serve } from './serve/server.ts';

const WIDTHS = [360, 480, 700, 900, 1280, 1920];
/** How often to look before something counts as different. A busy computer can take a picture too early. */
const TRIES = 4;
const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { original: { type: 'string' } },
});
const [name = 'page', only = '/'] = positionals;
const { looks } = (await import(`./${name}/looks.ts`)) as { looks: Looks };
const original = values.original ?? looks.original;

/** Serves our version, unless the site answers browsers itself. */
async function start() {
  if (looks.stage) return;
  const built = new Built(join(dist, name));
  const server = serve(() => built).listen(0, 'localhost');
  await new Promise((ready) => server.once('listening', ready));
  return server;
}
const server = await start();
const port = server && (server.address() as AddressInfo).port;
const sites = {
  ours: port ? `http://localhost:${port}` : original,
  original,
};
type Version = keyof typeof sites;

const folder = join(dist, 'compare', name);
rmSync(folder, { recursive: true, force: true });
mkdirSync(folder, { recursive: true });

type Theme = 'light' | 'dark';
type Seen = { lines: string[]; picture: Buffer };

/** A browser takes one picture at a time, so each theme has its own. */
const browsers = {
  light: await chromium.launch({ channel: 'chrome' }),
  dark: await chromium.launch({ channel: 'chrome' }),
};
/** Each version keeps its files between pages. */
const contexts = new Map<string, Promise<BrowserContext>>();
function context(version: Version, theme: Theme) {
  const made =
    contexts.get(version + theme) ??
    browsers[theme]
      .newContext({ colorScheme: theme, reducedMotion: 'reduce' })
      .then(async (one) => {
        await looks.stage?.(one, version === 'ours');
        await one.addInitScript(
          ([key, value]) => localStorage.setItem(key!, value!),
          [looks.theme, theme]
        );
        return one;
      });
  contexts.set(version + theme, made);
  return made;
}

/**
 * Loads a page afresh, and waits until it has everything that it asks for. A
 * page that waits for an answer itself gets two seconds.
 */
async function load(page: Page, address: string) {
  await page.goto('about:blank');
  await page.goto(address);
  await page
    .waitForLoadState('networkidle', { timeout: 2000 })
    .catch(() => undefined);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

/** Writes down what is on a page once it has drawn what it has to draw. */
async function see(page: Page, { isWindow }: Look): Promise<Seen> {
  await page.evaluate(
    () =>
      new Promise<void>((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => done()))
      )
  );
  const picture = await page.screenshot({
    fullPage: !isWindow,
    animations: 'disabled',
  });
  return { lines: await page.evaluate(tree), picture };
}

const helper = await browsers.light.newPage();

/** What differs between two pages, in words. */
async function differences(mine: Seen, theirs: Seen) {
  const found: string[] = [];
  const length = Math.max(mine.lines.length, theirs.lines.length);
  const at = Array.from({ length }, (_, i) => i).find(
    (i) => mine.lines[i] !== theirs.lines[i]
  );
  if (at !== undefined)
    found.push(`  ours:   ${mine.lines[at]}\n  theirs: ${theirs.lines[at]}`);
  const pixels = await difference(helper, mine.picture, theirs.picture);
  if (pixels)
    found.push(
      `  ${pixels.pixels} pixels differ, in ${pixels.box.join(' ')} of ${pixels.sizes}`
    );
  return found;
}

const asked = looks.answers.filter(({ path }) => path.startsWith(only));
const wrong = await compareAnswers(asked, sites.ours, original);
for (const one of wrong) console.warn(one);

let same = asked.length - wrong.length;
let different = wrong.length;

/** Compares one page at all of its widths. */
async function compare(look: Look, theme: Theme) {
  const addresses = [sites.ours, sites.original].map(
    (site) => site + look.path
  );
  const pages = await Promise.all(
    (['ours', 'original'] as const).map(async (version) =>
      (await context(version, theme)).newPage()
    )
  );
  const loadAll = () =>
    Promise.all(pages.map((page, i) => load(page, addresses[i]!)));
  await loadAll();
  for (const width of look.widths ?? WIDTHS) {
    for (let left = TRIES; left > 0; left--) {
      const [mine, theirs] = await Promise.all(
        pages.map(async (page) => {
          await page.setViewportSize({ width, height: 800 });
          await look.act?.(page);
          return await see(page, look);
        })
      );
      const found = await differences(mine!, theirs!);
      if (!found.length) {
        same++;
        break;
      }
      if (left > 1) {
        await loadAll();
        continue;
      }
      different++;
      const after = look.after ? `, ${look.after}` : '';
      const title = `${look.path}${after}, ${width} ${theme}`;
      console.warn(`${title}\n${found.join('\n')}`);
      keep(title, mine!, theirs!);
    }
  }
  await Promise.all(pages.map((page) => page.close()));
}

function keep(title: string, mine: Seen, theirs: Seen) {
  const file = join(folder, title.replace(/[^\w-]+/g, '_'));
  writeFileSync(file + '.ours.png', mine.picture);
  writeFileSync(file + '.theirs.png', theirs.picture);
  writeFileSync(file + '.ours.txt', mine.lines.join('\n'));
  writeFileSync(file + '.theirs.txt', theirs.lines.join('\n'));
}

const queue = looks.pages
  .filter(({ path }) => path.startsWith(only))
  .flatMap((look) => [
    () => compare(look, 'light'),
    () => compare(look, 'dark'),
  ])
  .values();
await Promise.all(
  Array.from({ length: 8 }, async () => {
    for (const next of queue) await next();
  })
);
await Promise.all(Object.values(browsers).map((one) => one.close()));
server?.close();
console.warn(
  `${same} of ${same + different} are the same as on ${original}` +
    (different ? `. Pictures of the others are in ${folder}` : '')
);
process.exitCode = different ? 1 : 0;

/**
 * Compares a built site with the original in a browser: everything that is on a
 * page, its styles and every pixel, at several widths, light and dark. What
 * people do with the pages and what the servers answer to other requests has to
 * lead to the same too.
 *
 *   node compare.ts page                     all of gt.page, in Chrome
 *   node compare.ts page /legal              only addresses that start so
 *   node compare.ts docs --widths 1280       only this width
 *   node compare.ts docs --browser firefox   in Firefox, or in WebKit as `webkit`
 *
 * The original has to run already. In the root of the repository,
 * `pnpm original:build:web && pnpm original:preview` serves its gt.page, and
 * `pnpm original:build:docs && pnpm original:preview:docs` its docs. What
 * differs ends up in `dist/compare`.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import type { BrowserContext, Page } from 'playwright-core';
import { dist } from './build/folders.ts';
import { compareAnswers } from './compare/answers.ts';
import { browsers, isBrowser, ownClipboard } from './compare/browsers.ts';
import type { Look, Looks } from './compare/looks.ts';
import { difference } from './compare/pixels.ts';
import { styles } from './compare/styles.ts';
import { joinTexts } from './compare/texts.ts';
import { tree } from './compare/tree.ts';
import { compareWalk } from './compare/walks.ts';
import { Built, serve } from './serve/server.ts';

const WIDTHS = [360, 480, 700, 900, 1280, 1920];
/**
 * How often to look before something counts as different. A busy computer can
 * take a picture too early or hold a key for too long, but never twice in the
 * same way.
 */
const TRIES = 4;
const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    browser: { type: 'string', default: 'chrome' },
    original: { type: 'string' },
    widths: { type: 'string' },
  },
});
const chosen = values.widths?.split(',').map(Number);
if (!isBrowser(values.browser))
  throw new Error(
    `${values.browser} isn’t ${Object.keys(browsers).join(', ')}`
  );
const launch = browsers[values.browser];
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

/**
 * A browser takes one picture at a time, so each version has its own for each
 * theme. They keep their files between pages.
 */
const contexts = new Map<string, Promise<BrowserContext>>();
async function open(version: Version, theme: Theme) {
  const browser = await launch();
  const context = await browser.newContext({
    colorScheme: theme,
    reducedMotion: 'reduce',
  });
  await ownClipboard(context);
  await looks.stage?.(context, version === 'ours');
  await context.addInitScript(
    ([key, value]) => localStorage.setItem(key!, value!),
    [looks.theme, theme]
  );
  return context;
}
function context(version: Version, theme: Theme) {
  const made = contexts.get(version + theme) ?? open(version, theme);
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

/**
 * Writes down what is on a page once it has drawn what it has to draw, with all
 * styles if `isExact`.
 */
async function see(
  page: Page,
  { isWindow }: Look,
  isExact: boolean
): Promise<Seen> {
  await page.evaluate(
    () =>
      new Promise<void>((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => done()))
      )
  );
  const split = await page.evaluateHandle(joinTexts);
  const lines = await page.evaluate(tree);
  if (isExact) lines.push(...(await page.evaluate(styles)));
  const picture = await page.screenshot({
    fullPage: !isWindow,
    animations: 'disabled',
  });
  await split.evaluate((undo) => undo());
  return { lines, picture };
}

/** The part of a long line around the place where it differs from another. */
function around(line = '(nothing)', other = '') {
  const at = Array.from(line).findIndex((one, i) => one !== other[i]);
  if (line.length < 300 || at < 0) return line.slice(0, 300);
  return `${line.slice(0, 60)} .. ${line.slice(Math.max(60, at - 60), at + 100)}`;
}

const helper = await launch();
const reader = await helper.newPage();

/** What differs between two pages, in words. */
async function differences(mine: Seen, theirs: Seen) {
  const found: string[] = [];
  const length = Math.max(mine.lines.length, theirs.lines.length);
  const at = Array.from({ length }, (_, i) => i).find(
    (i) => mine.lines[i] !== theirs.lines[i]
  );
  if (at !== undefined)
    found.push(
      `  ours:   ${around(mine.lines[at], theirs.lines[at])}\n` +
        `  theirs: ${around(theirs.lines[at], mine.lines[at])}`
    );
  const pixels = await difference(reader, mine.picture, theirs.picture);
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

/** Looks again while something differs, until that is the same twice. */
async function settle<Seen extends { found: string[] }>(
  look: (isFirst: boolean) => Promise<Seen>
) {
  let last = '';
  for (let left = TRIES; ; left--) {
    const seen = await look(left === TRIES);
    const words = seen.found.join('\n');
    if (!words || words === last || left === 1) return seen;
    last = words;
  }
}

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
  const widths = (look.widths ?? WIDTHS).filter(
    (one) => !chosen || chosen.includes(one)
  );
  for (const width of widths) {
    const { found, mine, theirs } = await settle(async (isFirst) => {
      if (!isFirst) await loadAll();
      const [mine, theirs] = await Promise.all(
        pages.map(async (page) => {
          await page.setViewportSize({ width, height: 800 });
          const failed = await look.act?.(page).then(
            () => undefined,
            (error: Error) => error.message
          );
          const seen = await see(page, look, width === widths.at(-1));
          if (failed) seen.lines.unshift(failed);
          return seen;
        })
      );
      return {
        found: await differences(mine!, theirs!),
        mine: mine!,
        theirs: theirs!,
      };
    });
    if (!found.length) {
      same++;
      continue;
    }
    different++;
    const after = look.after ? `, ${look.after}` : '';
    const title = `${look.path}${after}, ${width} ${theme}`;
    console.warn(`${title}\n${found.join('\n')}`);
    keep(title, mine, theirs);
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

/** Each version has its own browser for the walks, and with it a clipboard. */
async function walk() {
  const walks = (looks.walks ?? []).filter(({ path }) => path.startsWith(only));
  if (!walks.length) return;
  const versions = await Promise.all(
    (['ours', 'original'] as const).map(async (version) => ({
      browser: await launch(),
      site: sites[version],
    }))
  );
  await Promise.all(
    walks.map(async (one) => {
      const { found, seen } = await settle(() => compareWalk(one, versions));
      same += one.steps.length - found.length;
      different += found.length;
      if (!found.length) return;
      console.warn(`${one.name}\n${found.join('\n')}`);
      for (const [i, version] of ['ours', 'theirs'].entries())
        writeFileSync(
          join(folder, `${one.name.replaceAll(' ', '_')}.${version}.txt`),
          seen[i]!
        );
    })
  );
  await Promise.all(versions.map(({ browser }) => browser.close()));
}

const queue = looks.pages
  .filter(({ path }) => path.startsWith(only))
  .flatMap((look) => [
    () => compare(look, 'light'),
    () => compare(look, 'dark'),
  ])
  .values();
await Promise.all([
  walk(),
  ...Array.from({ length: 8 }, async () => {
    for (const next of queue) await next();
  }),
]);
for (const one of contexts.values()) await (await one).browser()?.close();
await helper.close();
server?.close();
console.warn(
  `${same} of ${same + different} are the same as on ${original}` +
    (different ? `. Pictures of the others are in ${folder}` : '')
);
process.exitCode = different ? 1 : 0;

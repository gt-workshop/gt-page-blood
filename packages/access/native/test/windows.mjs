// Our window and Chrome say the same to a program that asks with UI Automation, as screen readers do on Windows. Each shows pages
// in a window of its own, and packages/access/native/trial asks both. Only Windows can run this.
//
//   node scripts/alone.mjs all node packages/access/native/test/windows.mjs --pages 200 --out FOLDER
//
// It fails when they say less of the same than they did so far. What still differs is rare in an app, such as an element around what
// is in `<details>`, and a made-up page has no lines and no letters that look like something.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { build } from '../../../../tools/bloodjs/kept.mjs';
import { openChrome } from '../../test/chrome.mjs';
import { madeUp } from '../../test/pages.mjs';
import { written } from '../../test/written.mjs';
import { compare } from './told.mjs';

const { values } = parseArgs({
  options: {
    pages: { type: 'string', default: '60' },
    out: { type: 'string', default: 'out' },
  },
});
const out = resolve(values.out);
mkdirSync(out, { recursive: true });
const root = fileURLToPath(new URL('../../../..', import.meta.url));
const trial = join(out, 'trial.exe');
build('blood', ['build', 'access.native.trial.main', '--dev', '-o', trial], {
  cwd: root,
});
const ask = (...args) =>
  execFileSync(trial, args, { timeout: 120_000, encoding: 'utf8' });
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const lines = (file) =>
  readFileSync(file, 'utf8').trim().split('\n').map(JSON.parse);

const SEED = 5;
const pages = Array.from({ length: +values.pages }, (_, i) => madeUp(i + 1));
const chrome = await openChrome({
  headless: false,
  args: ['--force-renderer-accessibility'],
});
const theirs = [];
const both = [];
for (const [i, page] of pages.entries()) {
  const title = `Page ${i}`;
  both.push(written(await chrome.look(page, true), title).lines);
  // Only documents have dots and numbers before the items of a list, and those draw their own.
  await chrome.page.addStyleTag({ content: 'li { list-style: none }' });
  await chrome.page.evaluate((name) => void (document.title = name), title);
  // Chrome tells about a change a moment after it has happened.
  await pause(150);
  const file = join(out, 'asked');
  ask('other', `${title} `, file);
  const tree = read(file);
  ask('other', `${title} `, file, `${SEED}`);
  theirs.push({ name: title, html: page.html, tree, texts: read(file) });
}
await chrome.close();
writeFileSync(join(out, 'chrome.json'), JSON.stringify(theirs));
const file = join(out, 'pages');
writeFileSync(file, `${both.join('\n')}\n`);
ask(file);
ask('texts', `${SEED}`, file);
const trees = lines(`${file}.window`);
const texts = lines(`${file}.texts`);
const ours = trees.map((one, i) => ({ ...one, texts: texts[i].texts }));
writeFileSync(join(out, 'ours.json'), JSON.stringify(ours));
const found = compare(theirs, ours);
console.log(
  `Trees: ${found.trees}\n\nTexts: ${found.texts}\n\nAll of it is in ${out}`
);
/** How many of a thousand values may differ: what did on 60 pages, and a little more for what Chrome tells too late. */
const MOST = { trees: 3, texts: 30 };
for (const [what, { count, values }] of Object.entries(found))
  if (count * 1000 > values * MOST[what]) {
    console.error(`${count} of ${values} values differ in the ${what}`);
    process.exitCode = 1;
  }

// Measures the original and the new version, one after the other in the same browser, and says how they compare.
//
//   pnpm measure:app                  everything, which takes some minutes
//   pnpm measure:app typing opening   the parts whose name has one of these words
//   pnpm measure:app --list           only says which parts there are
//   pnpm measure:app --on phone       as on a phone: a slow processor and a slow line
//
// See measuring.md for the other options and for what the numbers mean.
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import {
  arch,
  availableParallelism,
  cpus,
  loadavg,
  platform,
  tmpdir,
} from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { DEVICES } from './devices.mjs';
import { isThere } from './get.mjs';
import { makeCertificate, openFront } from './speed/front.mjs';
import { MOBILE, PARTS, PARTS_ON_A_DEVICE } from './speed/parts.mjs';

const { chromium } = createRequire(
  new URL('../../apps/web/package.json', import.meta.url)
)('playwright-core');
/** What the original needed, for the times when it isn't running. */
const SAVED = new URL('original.json', import.meta.url);
/** A part that takes longer than this got stuck. */
const PATIENCE = 90_000;

const { values: options, positionals: words } = parseArgs({
  allowPositionals: true,
  options: {
    original: { type: 'string', default: 'http://localhost:9464' },
    new: { type: 'string', default: 'http://localhost:9463' },
    same: { type: 'boolean' },
    runs: { type: 'string', default: '3' },
    save: { type: 'boolean' },
    list: { type: 'boolean' },
    on: { type: 'string' },
    slower: { type: 'string', default: String(MOBILE.slower) },
  },
});
const runs = Number(options.runs);
if (options.on && (!DEVICES[options.on] || options.save)) {
  console.error(
    options.save
      ? 'Only numbers of a computer are kept in original.json.'
      : `There are only ${Object.keys(DEVICES).join(', ')}, and no ${options.on}.`
  );
  process.exit(1);
}
const device = options.on && {
  ...DEVICES[options.on],
  ...MOBILE,
  slower: Number(options.slower),
};
const all = device ? PARTS_ON_A_DEVICE : PARTS;
const plain = (text) => text.toLowerCase().replaceAll('-', ' ');
const parts = all.filter(
  ({ name }) =>
    !words.length || words.some((word) => plain(name).includes(plain(word)))
);
if (options.list || !parts.length) {
  if (!parts.length) console.log('Nothing that is measured is called so.');
  console.log(all.map(({ name }) => name).join('\n'));
  process.exit(options.list ? 0 : 1);
}

const saved =
  !device && existsSync(SAVED) && JSON.parse(readFileSync(SAVED, 'utf8'));
const certificate = makeCertificate();
const sides = [];
for (const [name, url] of [
  ['original', options.original],
  ['new', options.same ? options.original : options.new],
])
  if (await isThere(url))
    sides.push({
      name,
      front: await openFront(url, certificate),
      numbers: new Map(),
    });
  else console.log(`Nothing answers at ${url}, where the ${name} one belongs.`);
const original = sides.find(({ name }) => name === 'original');
if (!sides.length || (options.save && !original)) process.exit(1);
if (!original && saved)
  console.log(
    `The numbers of the original are those of ${saved.date}: ${saved.machine}, load ${saved.load}.`
  );

const launch = {
  headless: true,
  args: [
    certificate.flag,
    '--host-resolver-rules=MAP localhost localhost, MAP * ~NOTFOUND',
  ],
};
const browser = await chromium.launch(launch);

/** Takes the numbers of one part once. */
async function take(part, { front, numbers }) {
  const profiles = [];
  /** A window as people have them. In the others, which are private, the browser doesn't keep what it has compiled. */
  async function openProfile(options) {
    const folder = mkdtempSync(join(tmpdir(), 'gt-page-profile-'));
    const context = await chromium.launchPersistentContext(folder, {
      ...launch,
      ...options,
    });
    profiles.push({ context, folder });
    return context;
  }
  const late = Promise.withResolvers();
  const timer = setTimeout(
    () => late.reject(new Error('It got stuck.')),
    PATIENCE
  );
  try {
    const found = await Promise.race([
      part.measure({ browser, front, openProfile, device }),
      late.promise,
    ]);
    for (const [name, value] of Object.entries(found))
      numbers.getOrInsert(`${part.name} › ${name}`, []).push(value);
  } finally {
    clearTimeout(timer);
    for (const context of browser.contexts()) await context.close();
    for (const { context, folder } of profiles) {
      await context.close();
      rmSync(folder, { recursive: true, maxRetries: 3 });
    }
  }
}

const middle = (values) => values.toSorted((a, b) => a - b)[values.length >> 1];
const inShort = (values) => ({
  lowest: Math.min(...values),
  middle: middle(values),
  highest: Math.max(...values),
});
const inUnits = (key, value) => {
  if (/bytes/.test(key)) return `${(value / 1000).toFixed(0)} kB`;
  if (/memory/.test(key)) return `${(value / 1e6).toFixed(0)} MB`;
  if (/requests/.test(key)) return String(value);
  return `${value.toFixed(value < 10 ? 1 : 0)} ms`;
};
function inWords(key, all) {
  if (!all) return ' '.repeat(31);
  const [from, to] = [all.lowest, all.highest].map((one) => inUnits(key, one));
  const range = from === to ? '' : `${from} to ${to}`;
  return `${inUnits(key, all.middle).padStart(9)}  ${range.padEnd(20)}`;
}
function ratio(was, is) {
  if (!was?.middle || !is?.middle) return '';
  const times = is.middle / was.middle;
  if (times > 0.95 && times < 1.05) return 'the same';
  return times < 1
    ? `${(1 / times).toFixed(1)} times less`
    : `${times.toFixed(1)} times more`;
}

/** What is known of a part now, each version in a column of its own. */
function show(part) {
  const keys = new Set(sides.flatMap(({ numbers }) => [...numbers.keys()]));
  console.log(
    `\n${part.name.padEnd(42)}${'original'.padStart(9).padEnd(31)}${'new'.padStart(9)}`
  );
  for (const key of keys) {
    if (!key.startsWith(`${part.name} › `)) continue;
    const [was, is] = ['original', 'new'].map((name) => {
      const side = sides.find((one) => one.name === name);
      const values = side?.numbers.get(key);
      if (values) return inShort(values);
      return !side && name === 'original' ? saved?.numbers?.[key] : undefined;
    });
    console.log(
      `  ${key.slice(part.name.length + 3).padEnd(40)}${inWords(key, was)}${inWords(key, is)}${ratio(was, is)}`
    );
  }
}

if (device)
  console.log(
    `As on a ${options.on} of ${device.size.join(' × ')}: the processor takes ${device.slower} times as long, and visits come through a line with ${device.line.speed} megabits per second and ${device.line.delay} ms there and back.`
  );
// The fronts pack each file once, at the first visit, and that one doesn't count.
for (const { front } of sides)
  await take(PARTS[0], { front, numbers: new Map() });
const load = [loadavg()[0]];
const started = performance.now();
for (const part of parts) {
  for (let run = 0; run < runs; run++)
    // They take turns in being the first, so that neither gains from what the other one left.
    for (const side of run % 2 ? sides.toReversed() : sides)
      try {
        await take(part, side);
      } catch (error) {
        process.exitCode = 1;
        console.log(`\n${part.name}, ${side.name}: ${error.message}`);
      }
  show(part);
}
load.push(loadavg()[0]);
await browser.close();
for (const { front } of sides) front.close();

const about = {
  date: Temporal.Now.plainDateISO().toString(),
  machine: `${cpus()[0].model} with ${availableParallelism()} cores, ${platform()} ${arch()}`,
  browser: `Chromium ${browser.version()}`,
  load: load.map((value) => value.toFixed(0)).join(' to '),
  runs,
};
console.log(
  `\nThe middle of ${runs} runs in ${((performance.now() - started) / 1000).toFixed(0)} s, with the lowest and the highest. ${about.machine}, ${about.browser}, load ${about.load}.`
);
if (options.save) {
  // Parts that weren't measured this time keep their numbers.
  const numbers = { ...saved?.numbers };
  for (const [key, values] of original.numbers)
    numbers[key] = Object.fromEntries(
      Object.entries(inShort(values)).map(([name, value]) => [
        name,
        Number(value.toFixed(1)),
      ])
    );
  writeFileSync(SAVED, `${JSON.stringify({ ...about, numbers }, null, 2)}\n`);
  console.log('The numbers of the original are kept in original.json.');
}

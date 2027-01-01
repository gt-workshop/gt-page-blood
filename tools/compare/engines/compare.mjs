// Somebody does things by chance in the original and in the new version side by side, in the engines of Safari and Firefox.
// Everything else plays in Chrome, where time can stand still. Here it goes by, so only what differs each time counts.
//
//   pnpm compare:engines                        a minute in each
//   pnpm compare:engines firefox --minutes 5    five minutes in one
//   pnpm compare:engines webkit 4711            one walk again, as long as nobody changes what walks are made of
//
// ../README.md says more.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { original } from '../original.mjs';
import { explore } from '../random.mjs';
import { walkBoth } from './both.mjs';
import { known } from './known.mjs';
import { walk } from './walks.mjs';

const ENGINES = ['webkit', 'firefox'];
const STEPS = 20;
/** How often two versions have to differ in a walk before it counts. */
const TIMES = 3;
/** How long to look for a shorter walk that shows the same, in milliseconds. */
const SHORTENING = 90_000;

const { values: options, positionals: words } = parseArgs({
  allowPositionals: true,
  options: {
    original: { type: 'string', default: original.url },
    new: { type: 'string', default: 'http://localhost:9463' },
    minutes: { type: 'string', default: '1' },
    pages: { type: 'string', default: '2' },
    results: { type: 'string' },
  },
});
const numbers = words.map(Number).filter((number) => number >= 0);
const named = words.filter((word) => Number.isNaN(Number(word)));
const unknown = named.find((word) => !ENGINES.includes(word));
if (unknown) {
  console.error(`There are only ${ENGINES.join(' and ')}, and no ${unknown}.`);
  process.exit(1);
}
const SIDES = ['original', 'new'];
const urls = [options.original, options.new];
const results =
  options.results ??
  join(
    process.env.GT_PAGE_CACHE ?? join(homedir(), '.cache/gt-page'),
    'compare-engines'
  );
rmSync(results, { recursive: true, force: true });
mkdirSync(results, { recursive: true });

const playwright = createRequire(
  new URL('../../../apps/web/package.json', import.meta.url)
)('playwright-core');

/**
 * Linux moves the edges of letters onto pixels, and how far depends on what else their font has. The new version first loads
 * only parts of its fonts, and so nothing may move here, as in the pictures from Chrome.
 */
const env = {
  ...process.env,
  ...(process.platform === 'linux' && {
    FONTCONFIG_FILE: fileURLToPath(new URL('fonts.conf', import.meta.url)),
  }),
};

const started = performance.now();
const totals = { scenes: 0, same: 0, different: 0, failed: 0, captures: 0 };
/** Everything that differs, and how often something did that is known. */
const found = [];
const meant = new Map();

/** Says how the two versions differ at the end of a walk, and keeps a picture of each. */
function report(engine, { number, look, blocks, steps }, result) {
  const { both, at, doing, difference, pictures: taken } = result;
  const names = both[0].captures.map(({ name }) => name);
  names[at] ??= doing;
  const scene = `${engine} › ${number}`;
  const moment = names[at];
  const recipe = [
    look,
    ...blocks.map(
      ({ title, folder }) =>
        `a document  ${JSON.stringify(title)}${folder === undefined ? '' : ' in a folder'}`
    ),
    ...steps.map((_, i) => `a step      ${names[i + 1] ?? 'the next one'}`),
  ];
  const said = difference
    ? difference.said
    : both.flatMap(({ failure }, i) =>
        failure ? `The ${SIDES[i]} version stopped: ${failure.message}` : []
      );
  const pictures = {};
  for (const [name, picture] of [
    ...SIDES.map((side, i) => [side, taken[i]]),
    ['difference', difference?.picture?.shown],
  ])
    if (picture) {
      pictures[name] = `${engine}-${number}.${name}.png`;
      writeFileSync(join(results, pictures[name]), picture);
    }
  found.push({ scene, moment, recipe, said, pictures });
  console.log(`\n${[scene, moment].filter(Boolean).join(' › ')}`);
  for (const line of [...recipe, ...said]) console.log(`  ${line}`);
  for (const [name, file] of Object.entries(pictures))
    console.log(`  ${name.padEnd(14)}${join(results, file)}`);
}

/** What a difference is about if it's known. */
const knownAs = (engine, { both, at, difference }) =>
  difference &&
  known(
    engine,
    difference,
    both.map(({ captures }) => captures[at])
  );

/** Takes a walk, and again if the two versions differ: what they don't do each time depends on the speed of the computer. */
async function judge(engine, sides, scene) {
  let result;
  for (let times = 0; times < TIMES; times++) {
    result = await walkBoth(sides, scene);
    totals.captures += result.both[0].captures.length;
    if (result.at === undefined) {
      if (times)
        console.log(`${engine} › ${scene.number} doesn’t always differ`);
      totals.same++;
      return;
    }
    const about = knownAs(engine, result);
    if (!about) continue;
    meant.set(about, (meant.get(about) ?? 0) + 1);
    return;
  }
  totals[result.difference ? 'different' : 'failed']++;
  const end = performance.now() + SHORTENING;
  const shortest = await explore(scene, async (one) => {
    if (one === scene) return result;
    if (performance.now() > end) return { both: result.both };
    const shorter = await walkBoth(sides, one);
    if (shorter.at === undefined || knownAs(engine, shorter))
      return { both: shorter.both };
    result = shorter;
    return shorter;
  });
  report(engine, shortest.scene, result);
}

for (const engine of named.length ? named : ENGINES) {
  const end = performance.now() + Number(options.minutes) * 60_000;
  const first = Math.floor(Math.random() * 1_000_000);
  let next = first;
  const numbersLeft = [...numbers];
  const take = () => {
    if (numbers.length) return numbersLeft.shift();
    return performance.now() < end ? next++ : undefined;
  };
  const lane = async () => {
    const sides = await Promise.all(
      urls.map(async (url) => ({
        url,
        browser: await playwright[engine].launch({ env }),
      }))
    );
    for (let number; (number = take()) !== undefined; ) {
      totals.scenes++;
      await judge(engine, sides, walk(number, STEPS));
    }
    await Promise.all(sides.map(({ browser }) => browser.close()));
  };
  await Promise.all(Array.from({ length: Number(options.pages) }, lane));
  if (!numbers.length)
    console.log(`\n${engine}: the walks ${first} to ${next - 1}`);
}

const seconds = (performance.now() - started) / 1000;
const onPurpose = [...meant.values()].reduce((sum, one) => sum + one, 0);
console.log(
  `\n${[
    `${totals.same} of ${totals.scenes} walks are the same`,
    totals.different && `${totals.different} differ`,
    totals.failed && `${totals.failed} stopped early`,
    onPurpose && `${onPurpose} ended at a known difference`,
  ]
    .filter(Boolean)
    .join(', ')}. ${totals.captures} moments in ${seconds.toFixed()} s.`
);
for (const [about, number] of meant) console.log(`  ${number}: ${about}`);
process.exitCode = found.length ? 1 : 0;
// For ../together.mjs, which puts this beside what the scenes have found.
writeFileSync(
  join(results, 'results.json'),
  JSON.stringify({ ...totals, seconds, meant: [...meant], found })
);

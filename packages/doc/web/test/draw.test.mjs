// Compares what our view draws with the original's: random documents, decorations, edits and selections.
import { test } from 'node:test';
import { open, start } from './browsers.mjs';
import { bundle } from './build.mjs';

/** A new seed for every run, unless SEED says which. TIMES runs everything more often. */
const seed = Number(process.env.SEED ?? Math.floor(Math.random() * 2 ** 32));
const times = Number(process.env.TIMES ?? 1);
const names = (process.env.BROWSERS ?? 'chrome,webkit,firefox').split(',');
/** Firefox takes much longer for each. */
const OFTEN = { chrome: 200, webkit: 200, firefox: 30 };
console.log(`SEED=${seed}`);

const script = await bundle('draw.mjs');
for (const name of names)
  test(`${name} draws the same`, { concurrency: true }, async () => {
    const page = await open(await start(name), script);
    const often = process.env.SEED ? 1 : OFTEN[name] * times;
    const { wrong } = await page.evaluate(([seed, often]) => tests.run('draw', seed, often), [seed, often]);
    if (wrong) throw new Error(wrong);
  });

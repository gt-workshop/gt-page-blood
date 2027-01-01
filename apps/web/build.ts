/**
 * Builds a website into `dist/page` or `dist/docs`, the way that Vercel takes
 * it. On Vercel it goes to `.vercel/output`. What the app on a computer serves
 * to a browser goes to `dist/signin`, and that app itself, shown by a browser
 * for a test, to `dist/app`.
 *
 *   node build.ts page
 *   node build.ts docs signin
 *
 * It says how much code each script begins with. A visitor of the editor waits
 * for that, so `test/first-load.test.ts` has a limit for it.
 *
 * `--quick` is for development: it leaves the scripts readable, and lets a
 * page reload itself when a new build is there.
 */
import { parseArgs } from 'node:util';
import { build } from './build/build.ts';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { quick: { type: 'boolean', default: false } },
});
for (const name of positionals.length ? positionals : ['page']) {
  const started = performance.now();
  const { folder, sizes } = await build(name, values.quick);
  const took = ((performance.now() - started) / 1000).toFixed(1);
  console.warn(`${folder} is ready after ${took} s`);
  for (const { name, whole, sent } of sizes)
    console.warn(`  ${name} begins with ${whole} bytes, ${sent} with Brotli`);
}

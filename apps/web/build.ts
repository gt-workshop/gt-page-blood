/**
 * Builds a website into `dist/page` or `dist/docs`, the way that Vercel takes
 * it. On Vercel it goes to `.vercel/output`.
 *
 *   node build.ts page
 *   node build.ts docs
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
const started = performance.now();
const name = positionals[0] ?? 'page';
const { folder } = await build(name, values.quick);
const took = ((performance.now() - started) / 1000).toFixed(1);
console.warn(`${folder} is ready after ${took} s`);

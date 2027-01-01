/** Turns Blood packages into JavaScript, in `dist/blood`. */
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { dist, root } from './folders.ts';

const tool = (name: string) => join(root, 'tools/bloodjs', name);

/** What the compiler says about a mistake goes to the terminal. */
const run = (program: string, args: string[]) =>
  execFileSync(program, args, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  });

/**
 * Each package has a folder of its own, with one module for each namespace.
 * What was built before from the same sources is only copied.
 *
 * `ALONE=page,view pnpm dev` builds these two packages as they are now, and
 * the last commit of all others. See `scripts/alone.mjs`.
 */
export function compile(names: string[]) {
  const { ALONE } = process.env;
  const start = ALONE
    ? [join(root, 'scripts/alone.mjs'), ALONE, 'bloodjs']
    : [tool('kept.mjs'), run(tool('bloodjs'), ['--path']).trim()];
  for (const name of names) {
    const out = join(dist, 'blood', name);
    const build = ['build', name, '--emit', 'js', '--fast', '-o', out];
    run(process.execPath, [...start, ...build]);
  }
}

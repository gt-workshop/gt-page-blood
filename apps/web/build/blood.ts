/** Turns Blood packages into JavaScript, in `dist/blood`. */
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { dist, root } from './folders.ts';

/**
 * Each package has a folder of its own, with one module for each namespace.
 *
 * `ALONE=page,view pnpm dev` builds these two packages as they are now, and
 * the last commit of all others. See `scripts/alone.mjs`.
 */
export function compile(names: string[]) {
  const { ALONE } = process.env;
  const [program, ...rest] = ALONE
    ? [process.execPath, join(root, 'scripts/alone.mjs'), ALONE, 'bloodjs']
    : [join(root, 'tools/bloodjs/bloodjs')];
  for (const name of names) {
    const out = join(dist, 'blood', name);
    execFileSync(
      program,
      [...rest, 'build', name, '--emit', 'js', '--fast', '-o', out],
      // What the compiler says about a mistake goes to the terminal.
      { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] }
    );
  }
}

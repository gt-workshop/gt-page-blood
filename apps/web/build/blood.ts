/** Turns Blood packages into JavaScript, in `dist/blood`. */
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { dist, root } from './folders.ts';

/** Each package has a folder of its own, with one module for each namespace. */
export function compile(names: string[]) {
  for (const name of names) {
    const out = join(dist, 'blood', name);
    execFileSync(
      join(root, 'tools/bloodjs/bloodjs'),
      ['build', name, '--emit', 'js', '--fast', '-o', out],
      // What the compiler says about a mistake goes to the terminal.
      { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] }
    );
  }
}

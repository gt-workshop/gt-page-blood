/** Turns Blood packages into JavaScript, in `dist/blood`. */
import { execFile, execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { dist, root } from './folders.ts';

const tool = (name: string) => join(root, 'tools/bloodjs', name);

/** What the compiler says about a mistake goes to the terminal. */
const run = (program: string, args: string[]) =>
  execFileSync(program, args, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  });
const start = promisify(execFile);

/**
 * Each package has a folder of its own, with one module for each namespace.
 * What was built before from the same sources is only copied.
 *
 * `ALONE=page,view pnpm dev` builds these two packages as they are now, and
 * the last commit of all others. See `scripts/alone.mjs`.
 */
export async function compile(names: string[]) {
  const { ALONE } = process.env;
  const build = (name: string) => {
    const out = join(dist, 'blood', name);
    return ['build', name, '--emit', 'js', '--fast', '-o', out];
  };
  if (ALONE) {
    // These share a folder, so one comes after the other.
    const alone = [join(root, 'scripts/alone.mjs'), ALONE, 'bloodjs'];
    for (const name of names) run(process.execPath, [...alone, ...build(name)]);
    return;
  }
  const kept = [tool('kept.mjs'), run(tool('bloodjs'), ['--path']).trim()];
  const builds = names.map((name) =>
    start(process.execPath, [...kept, ...build(name)], {
      cwd: root,
      maxBuffer: 1 << 28,
    })
  );
  const said = new Set<string>();
  let isBroken = false;
  for (const one of await Promise.allSettled(builds)) {
    isBroken ||= one.status === 'rejected';
    const { stderr } = one.status === 'fulfilled' ? one.value : one.reason;
    said.add(stderr);
  }
  // A mistake in a package that several of them use is the same for all.
  for (const one of said) process.stderr.write(one);
  if (isBroken) throw new Error('This Blood can’t be built');
}

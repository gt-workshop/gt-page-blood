// Fetches the packages that come from Blood itself, such as `ui`, as package.lock names them. A computer needs that once, and
// again when they change. What builds something does it when they are missing, so nobody has to know about it.
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { delimiter } from 'node:path';

/** Where the Blood installer puts it, for shells that don't have it on their path. */
const PATH = `${process.env.PATH}${delimiter}${homedir()}/.blood/bin`;

/** Fetches them for the workspace `cwd`. Blood only talks to the terminal, because others read what a build says. */
export function fetchPackages(cwd) {
  console.error('Fetching the packages that come from Blood');
  const { error, status } = spawnSync('blood', ['pkg', 'fetch'], {
    cwd,
    env: { ...process.env, PATH },
    stdio: ['ignore', 2, 2],
  });
  if (error)
    throw new Error('Install Blood first, as README.md says', { cause: error });
  if (status !== 0) throw new Error('Blood can’t fetch its packages');
}

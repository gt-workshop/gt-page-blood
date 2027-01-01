/** The grammars for the colors of code: one file for each language, made of the installed Shiki's. */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  globSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { join, relative } from 'node:path';
import { dist, root } from '../build/folders.ts';

const highlight = join(root, 'packages/highlight');
/** Where Shiki keeps its grammars, in a folder that has its version in the name. It is the same on every computer. */
const installed = relative(
  root,
  createRequire(join(root, 'apps/page/package.json')).resolve('shiki/langs')
);

/** Everything that the files are made of. */
function sources() {
  const hash = createHash('sha256').update(installed);
  for (const path of globSync('{LICENSE,scripts/*}', { cwd: highlight }).sort())
    hash.update(readFileSync(join(highlight, path)));
  return hash.digest('hex').slice(0, 8);
}

/** The address of their folder, and the files by theirs. They are only made when something has changed. */
export function grammars() {
  const name = `grammars-${sources()}`;
  const folder = join(dist, 'grammars', name);
  if (!existsSync(folder)) {
    const draft = `${folder}.new`;
    rmSync(draft, { recursive: true, force: true });
    const script = join(highlight, 'scripts/grammars.mjs');
    execFileSync(process.execPath, [script, draft], { stdio: 'inherit' });
    renameSync(draft, folder);
  }
  const address = `/assets/${name}`;
  const files = readdirSync(folder).map((file): [string, string] => [
    `${address}/${file}`,
    join(folder, file),
  ]);
  return { address, files };
}

// Builds the program that opens GT Page in a window which nobody sees, and the files that it reads.
import { execFileSync } from 'node:child_process';
import { cpSync, globSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { publicFiles } from '../../../apps/native/build/folders.ts';
import {
  withPlainFonts,
  writeFonts,
} from '../../../apps/native/build/fonts.ts';
import { joined, STYLES } from '../../../apps/native/build/styles.ts';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const folder = join(
  process.env.GT_PAGE_CACHE ?? join(homedir(), '.cache/gt-page'),
  'compare-native',
  basename(dirname(join(root, '.')))
);

const run = (...args) =>
  execFileSync(process.execPath, args, {
    cwd: root,
    stdio: ['ignore', 'ignore', 'inherit'],
  });

/** Where both are. */
export const places = {
  program: join(folder, 'trial'),
  resources: join(folder, 'resources'),
};

/** Makes both, and gives their places. Blood builds again only what has changed. */
export async function buildProgram() {
  const { program, resources } = places;
  rmSync(resources, { recursive: true, force: true });
  mkdirSync(resources, { recursive: true });
  for (const file of globSync('{gt-logo,landscape}.svg', { cwd: publicFiles }))
    cpSync(join(publicFiles, file), join(resources, file));
  await writeFonts(join(resources, 'fonts'));
  for (const [name, paths] of Object.entries(STYLES))
    writeFileSync(join(resources, name), withPlainFonts(joined(paths)));
  run('packages/highlight/scripts/grammars.mjs', join(resources, 'grammars'));
  run(
    'scripts/alone.mjs',
    'all',
    ...['blood', 'build', 'page.native.trial.main'],
    // With symbols, the program says where it was if it ends by itself.
    ...['--release', '--symbols', '-o', program]
  );
  return places;
}

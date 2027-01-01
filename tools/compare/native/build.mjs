// Builds the program that opens GT Page in a window which nobody sees, and the files that it reads.
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  withPlainFonts,
  writeFonts,
} from '../../../apps/native/build/fonts.ts';
import { writePictures } from '../../../apps/native/build/pictures.ts';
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

/** Fills a folder with the files that the program reads. */
export async function writeResources(folder) {
  mkdirSync(folder, { recursive: true });
  await writePictures(folder);
  await writeFonts(join(folder, 'fonts'));
  for (const [name, paths] of Object.entries(STYLES))
    writeFileSync(join(folder, name), withPlainFonts(joined(paths)));
  run('packages/highlight/scripts/grammars.mjs', join(folder, 'grammars'));
}

/** Makes both, and gives their places. Blood builds again only what has changed. */
export async function buildProgram() {
  const { program, resources } = places;
  rmSync(resources, { recursive: true, force: true });
  await writeResources(resources);
  run(
    'scripts/alone.mjs',
    'all',
    ...['blood', 'build', 'page.native.trial.main'],
    // With symbols, the program says where it was if it ends by itself.
    ...['--release', '--symbols', '-o', program]
  );
  return places;
}

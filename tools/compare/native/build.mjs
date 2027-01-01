// Builds the program that opens GT Page in a window which nobody sees, and the files that it reads.
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeDriver } from '../../../apps/native/build/driver.ts';
import {
  withPlainFonts,
  writeFonts,
} from '../../../apps/native/build/fonts.ts';
import { linuxCompiler } from '../../../apps/native/build/linux.ts';
import { writePictures } from '../../../apps/native/build/pictures.ts';
import { joined, STYLES } from '../../../apps/native/build/styles.ts';
import { HERE } from '../systems.mjs';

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

/** On Linux, a window needs libraries that the app brings along, or that it finds on a desktop. */
function prepareLinux(resources) {
  const computer = `linux-${process.arch}`;
  writeDriver(resources, computer);
  process.env.BLOOD_CC = linuxCompiler(computer);
}

/** Where both are. */
export const places = {
  program: join(folder, HERE === 'windows' ? 'trial.exe' : 'trial'),
  resources: join(folder, 'resources'),
};

/** Fills a folder with the files that the program reads. Call it before a build, which needs a compiler of its own on Linux. */
export async function writeResources(folder) {
  mkdirSync(folder, { recursive: true });
  if (HERE === 'linux') prepareLinux(folder);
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

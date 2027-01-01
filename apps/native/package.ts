/**
 * Makes the installers.
 *
 *   node package.ts                     for this computer, in dist/downloads
 *   node package.ts --target=windows    for another: mac-universal, windows, linux-x64 or linux-arm64
 *   node package.ts --release           signed for everybody’s Mac, in dist/release
 *
 * `--program=PATH` and `--resources=FOLDER` take what was built before, for a
 * computer that can't build one of them: see `build.ts`.
 */
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { VERSION } from './build/about.ts';
import { makeFolder, makeLocalMacApp, makeMacRelease } from './build/app.ts';
import { dist } from './build/folders.ts';
import { buildMacInstaller } from './build/mac-installer.ts';
import { signerFrom } from './build/mac-release.ts';
import { buildOtherInstallers } from './build/other-installers.ts';
import { HERE, type Computer } from './build/program.ts';

const TARGETS = new Map<string, Computer>([
  ['mac-universal', 'darwin-universal'],
  ['windows', 'win32-x64'],
  ['linux-x64', 'linux-x64'],
  ['linux-arm64', 'linux-arm64'],
]);

const { values } = parseArgs({
  options: {
    target: { type: 'string' },
    release: { type: 'boolean', default: false },
    program: { type: 'string' },
    resources: { type: 'string' },
  },
});
const computer = values.target ? TARGETS.get(values.target) : HERE;
if (!computer)
  throw new Error(
    `There is no target ${values.target}. Take one of these: ${[...TARGETS.keys()].join(', ')}.`
  );
const isMac = computer.startsWith('darwin');
if (values.release && !isMac)
  throw new Error('Only the app for a Mac is signed here, and only on a Mac.');

const downloads = join(dist, 'downloads');
if (!isMac) {
  const folder = await makeFolder(computer, values);
  await buildOtherInstallers(folder, computer, downloads);
} else if (values.release) {
  const signer = signerFrom(process.env);
  const app = await makeMacRelease(signer);
  const release = join(dist, 'release');
  for (const file of await buildMacInstaller(app, VERSION, release, signer))
    console.warn(file);
} else {
  const app = await makeLocalMacApp(computer, 'local');
  for (const file of await buildMacInstaller(app, VERSION, downloads))
    console.warn(file);
}

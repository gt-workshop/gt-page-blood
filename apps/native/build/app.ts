/** Makes the app for a computer, ready to run but without an installer. */
import { chmodSync, cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { updateConfig } from '../../desktop/scripts/updates.ts';
import { about, NAME, type Build } from './about.ts';
import { dist } from './folders.ts';
import { writeIcon } from './icon.ts';
import { makeMacApp, signForHere } from './mac-app.ts';
import { signApp, teamOf, type Signer } from './mac-release.ts';
import { compile, compileUniversal, HERE, type Computer } from './program.ts';
import { writeResources } from './resources.ts';

/** What the program is called on Linux. Its window goes by the same name there. */
export const LINUX_PROGRAM = 'gt-page';

/** Somewhere for what only the packager needs. */
function work(name: string) {
  const folder = join(dist, 'work');
  mkdirSync(folder, { recursive: true });
  return join(folder, name);
}

/** Where the app for this Mac is made, and the one for another computer. */
const macApp = (build: Build) =>
  join(dist, build === 'development' ? 'dev' : '.', `${NAME}.app`);
const folderFor = (computer: Computer) => join(dist, `${NAME}-${computer}`);
/** Where `pnpm dev` leaves the app. */
export const lastApp = () =>
  process.platform === 'darwin' ? macApp('development') : folderFor(HERE);

/** The app for this Mac. It never gets new versions, because nobody has signed it. */
export function makeLocalMacApp(computer: Computer, build: Build) {
  const program = work(computer);
  compile(computer, program);
  const path = macApp(build);
  makeMacApp(path, { about: about(build), program });
  signForHere(path);
  return path;
}

/** The app for everybody’s Mac. */
export function makeMacRelease(signer: Signer) {
  const program = work('darwin-universal');
  compileUniversal(program);
  const path = join(dist, 'release', `${NAME}.app`);
  const feed = updateConfig('darwin', process.env);
  makeMacApp(path, { about: about('release', teamOf(signer)), program, feed });
  signApp(path, signer);
  return path;
}

/**
 * The folder with the app for Windows or Linux. `program` is one that was
 * built before, maybe on another computer.
 */
export function makeFolder(computer: Computer, program?: string) {
  const isWindows = computer.startsWith('win32');
  const compiled = program ?? work(computer + (isWindows ? '.exe' : ''));
  if (!program) compile(computer, compiled);
  const folder = folderFor(computer);
  const resources = join(folder, 'resources');
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  const to = join(folder, isWindows ? `${NAME}.exe` : LINUX_PROGRAM);
  cpSync(compiled, to);
  chmodSync(to, 0o755);
  writeResources(resources, about('release'));
  // An AppImage adds itself to the computer's list of apps, with this picture.
  if (!isWindows) writeIcon(join(resources, 'icon.png'));
  // The installers for Linux write this themselves, each with its own kind.
  if (isWindows)
    writeFileSync(
      join(resources, 'app-update.yml'),
      updateConfig('win32', process.env)
    );
  return folder;
}

/** Makes the app for a computer, ready to run but without an installer. */
import { chmodSync, cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { updateConfig } from '../../desktop/scripts/updates.ts';
import { about, LINUX_PROGRAM, NAME, type Build } from './about.ts';
import { writeDriver } from './driver.ts';
import { dist } from './folders.ts';
import { writeIcon } from './icon.ts';
import { makeMacApp, signForHere } from './mac-app.ts';
import { signApp, teamOf, type Signer } from './mac-release.ts';
import { compile, HERE, type Computer } from './program.ts';
import { writeResources } from './resources.ts';
import { describeProgram } from './windows.ts';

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

/** The app for a Mac of somebody who works on it. It never gets new versions, because nobody has signed it. */
export async function makeLocalMacApp(computer: Computer, build: Build) {
  const program = work(computer);
  compile(computer, program);
  const path = macApp(build);
  await makeMacApp(path, { about: about(build), program });
  signForHere(path);
  return path;
}

/** The app for everybody’s Mac. */
export async function makeMacRelease(signer: Signer) {
  const program = work('darwin-universal');
  compile('darwin-universal', program);
  const path = join(dist, 'release', `${NAME}.app`);
  const feed = updateConfig('darwin', process.env);
  const made = about('release', teamOf(signer));
  await makeMacApp(path, { about: made, program, feed });
  signApp(path, signer);
  return path;
}

/** What another computer has built before. */
export type Built = { program?: string; resources?: string };

/** The folder with the app for Windows or Linux. */
export async function makeFolder(computer: Computer, built: Built = {}) {
  const isWindows = computer.startsWith('win32');
  const compiled = built.program ?? work(computer + (isWindows ? '.exe' : ''));
  if (!built.program) compile(computer, compiled);
  const folder = folderFor(computer);
  const resources = join(folder, 'resources');
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  const to = join(folder, isWindows ? `${NAME}.exe` : LINUX_PROGRAM);
  cpSync(compiled, to);
  chmodSync(to, 0o755);
  if (isWindows) describeProgram(to, writeIcon(work('GT.ico')));
  if (built.resources) cpSync(built.resources, resources, { recursive: true });
  else await writeResources(resources, about('release'));
  if (computer === 'linux-x64' || computer === 'linux-arm64') {
    writeDriver(resources, computer);
    // An AppImage adds itself to the computer's list of apps, with this picture.
    writeIcon(join(resources, 'icon.png'));
    // And this one is for the window.
    writeIcon(join(resources, 'icon.argb'));
  }
  // The installers for Linux write this themselves, each with its own kind.
  if (isWindows)
    writeFileSync(
      join(resources, 'app-update.yml'),
      updateConfig('win32', process.env)
    );
  return folder;
}

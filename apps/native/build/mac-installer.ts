/** What people download for a Mac, and what an installed app gets as its next version. */
import { createHash } from 'node:crypto';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { Arch, build, Platform, type CliOptions } from 'electron-builder';
import { macInstallerBackground } from '../../desktop/scripts/macInstaller.ts';
import { downloadFiles } from '../../page/src/library/downloads.ts';
import {
  macUpdateZip,
  updateIndexes,
} from '../../page/src/library/updateFiles.ts';
import { ID } from './about.ts';
import { app as native } from './folders.ts';
import { writeIcon } from './icon.ts';
import { signImage, type Signer } from './mac-release.ts';
import { LOWEST_DARWIN } from './program.ts';
import { run as runs, type Run } from './run.ts';

export type Tools = {
  pack?: (options: CliOptions) => Promise<unknown>;
  run?: Run;
};

/**
 * Puts an app into a disk image in the folder `output`. With a signer there is
 * also a ZIP for installed apps and the list that leads to it.
 */
export async function buildMacInstaller(
  app: string,
  version: string,
  output: string,
  signer?: Signer,
  { pack = build, run = runs }: Tools = {}
) {
  // Out of sight until all checks have passed, so that a mistake leaves the last files as they are.
  mkdirSync(output, { recursive: true });
  const staging = mkdtempSync(join(output, '.installer-'));
  try {
    const files: string[] = [downloadFiles.macos];
    await pack(await imageOf(app, staging, Boolean(signer)));
    if (signer) {
      signImage(join(staging, downloadFiles.macos), signer, run);
      files.push(...writeUpdate(app, version, staging, run));
    }
    for (const file of files)
      renameSync(join(staging, file), join(output, file));
    return files.map((file) => join(output, file));
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

/** What electron-builder is told. It only packs the app, whatever that is made with. */
async function imageOf(
  app: string,
  staging: string,
  isUniversal: boolean
): Promise<CliOptions> {
  return {
    projectDir: native,
    prepackaged: app,
    publish: 'never',
    targets: Platform.MAC.createTarget(
      'dmg',
      ...(isUniversal ? [Arch.universal] : [])
    ),
    config: {
      appId: ID,
      // It wants to know, and does nothing with it.
      electronVersion: '1.0.0',
      directories: { output: staging },
      publish: null,
      dmg: {
        artifactName: downloadFiles.macos,
        title: 'Install GT Page',
        icon: writeIcon(join(staging, 'GT.icns')),
        background: await macInstallerBackground(staging),
        iconSize: 96,
        iconTextSize: 13,
        contents: [
          { type: 'file', x: 104, y: 220 },
          { type: 'link', path: '/Applications', x: 326, y: 220 },
        ],
        writeUpdateInfo: false,
      },
    },
  };
}

/**
 * Packs the app for those who have it already. Squirrel.Mac in the Electron
 * app and our own updater both want a ZIP with the app and its links.
 */
export function writeUpdate(
  app: string,
  version: string,
  folder: string,
  run: Run = runs
) {
  const zip = join(folder, macUpdateZip);
  run('ditto', ['-c', '-k', '--sequesterRsrc', '--keepParent', app, zip]);
  const data = readFileSync(zip);
  if (!data.length) throw new Error(`${zip} is empty`);
  const sha512 = createHash('sha512').update(data).digest('base64');
  const list = {
    version,
    files: [{ url: macUpdateZip, size: data.length, sha512 }],
    // Macs with an older system keep the version that they have. This is about the kernel.
    minimumSystemVersion: LOWEST_DARWIN,
    releaseDate: new Date().toISOString(),
  };
  // JSON is YAML too.
  writeFileSync(join(folder, updateIndexes.macos), JSON.stringify(list));
  return [macUpdateZip, updateIndexes.macos];
}

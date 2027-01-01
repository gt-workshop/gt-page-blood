/** The installers for Windows and Linux. */
import { join } from 'node:path';
import { build, type CliOptions, type Configuration } from 'electron-builder';
import { buildInstallers } from '../../desktop/scripts/installers.ts';
import { LINUX_PROGRAM } from './about.ts';
import { app as native, dist, root } from './folders.ts';
import { writeIcon } from './icon.ts';
import type { Computer } from './program.ts';

const scripts = join(root, 'apps/desktop/scripts');

/**
 * What the program needs on Linux, as Debian calls it. Nothing of this comes
 * along, so that the system keeps it up to date.
 */
const NEEDS = [
  // `linux.ts` says why this one.
  'libc6 (>= 2.35)',
  // The window, and a driver that can draw it.
  'libdbus-1-3',
  'libfontconfig1',
  'libfreetype6',
  'libgcc-s1',
  'libharfbuzz0b',
  'libvulkan1',
  'libwayland-client0',
  'libxcb-randr0',
  'libxcb1',
  'libxkbcommon0',
  'mesa-vulkan-drivers | vulkan-icd',
  // Requests, accounts, and links into the browser.
  'libcurl4t64 (>= 7.68) | libcurl4 (>= 7.68)',
  'libsecret-1-0 (>= 0.19)',
  'libssl3t64 | libssl3',
  'xdg-utils',
];

/**
 * Makes the same installers as the original, out of a folder with our app. The
 * original says what they look like, and ours where its own files are and what
 * an app without Chromium needs.
 */
export async function buildOtherInstallers(
  folder: string,
  computer: Computer,
  output: string,
  pack: (options: CliOptions) => Promise<string[]> = build
) {
  const [platform, arch] = computer.split('-') as [
    NodeJS.Platform,
    NodeJS.Architecture,
  ];
  await buildInstallers(folder, platform, arch, output, (options) =>
    pack({
      ...options,
      projectDir: native,
      config: ours(options.config as Configuration),
    })
  );
}

function ours(config: Configuration): Configuration {
  return {
    ...config,
    // It wants to know, and does nothing with it.
    electronVersion: '1.0.0',
    // Windows and Debian know the installed app by this name.
    extraMetadata: { name: 'gt-page-desktop' },
    win: { ...config.win, icon: writeIcon(join(dist, 'work/GT.ico')) },
    nsis: { ...config.nsis, include: join(scripts, 'windows.nsh') },
    linux: {
      ...config.linux,
      executableName: LINUX_PROGRAM,
      icon: writeIcon(join(dist, 'work/GT.png')),
    },
    deb: {
      ...config.deb,
      depends: NEEDS,
      recommends: ['xdg-desktop-portal', 'libgtk-3-0t64 | libgtk-3-0'],
      afterInstall: join(native, 'linux/after-install.sh'),
      afterRemove: join(native, 'linux/after-remove.sh'),
    },
  };
}

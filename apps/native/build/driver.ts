/**
 * A driver for Vulkan that draws with the processor, and the library that looks
 * for drivers. Some computers have none for their graphics card, and the app
 * brings these along for them, as the Electron app does. They are the same files
 * as there.
 */
import {
  cpSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fetchAll, fileOf, keptFolder } from './downloads.ts';
import type { Linux } from './linux.ts';
import { run } from './run.ts';

const ELECTRON =
  'https://github.com/electron/electron/releases/download/v45.8.3/electron-v45.8.3';
const SUMS: Record<Linux, string> = {
  'linux-x64':
    '274b637d90afc70e027efac2423161769b4ccc953c3af248d0287af6e6fe5d4c',
  'linux-arm64':
    '25f49e194042f771abd72b5524ed4750112d4da7101a3ee35f788c8ddbe1f447',
};

const FILES = [
  'libvulkan.so.1',
  'libvk_swiftshader.so',
  'vk_swiftshader_icd.json',
];
/** What the licenses of these call the projects that they are made of. */
const PROJECTS = [
  'SwiftShader',
  'SPIRV-Headers',
  'SPIRV-Tools',
  'Vulkan API headers',
  'Vulkan Loader Components',
];

/** The folder with both, and with their licenses. The first time, it downloads 124 MB. */
export function driverFor(computer: Linux): string {
  const url = `${ELECTRON}-${computer}.zip`;
  const sha256 = SUMS[computer];
  return keptFolder([url, sha256, FILES, PROJECTS], (folder) => {
    fetchAll(folder, [{ url, sha256 }]);
    const zip = join(folder, fileOf(url));
    const all = 'LICENSES.chromium.html';
    run('unzip', ['-q', zip, ...FILES, all, '-d', folder]);
    const licenses = licensesIn(readFileSync(join(folder, all), 'utf8'));
    writeFileSync(join(folder, 'licenses.txt'), licenses);
    for (const file of [zip, join(folder, all)]) rmSync(file);
  });
}

/** Makes a program draw with the driver in a folder, whatever else the computer has. So its pictures are the same everywhere. */
export function onlyDriver(folder: string) {
  const driver = join(folder, 'vk_swiftshader_icd.json');
  return {
    VK_DRIVER_FILES: driver,
    // The library of an older system only knows this name.
    VK_ICD_FILENAMES: driver,
    LD_LIBRARY_PATH: folder,
  };
}

/** Puts both into the `vulkan` folder of the app, and what their authors want to be said beside the other licenses. */
export function writeDriver(resources: string, computer: Linux) {
  const kept = driverFor(computer);
  const to = join(resources, 'vulkan');
  mkdirSync(to, { recursive: true });
  for (const file of FILES) cpSync(join(kept, file), join(to, file));
  cpSync(join(kept, 'licenses.txt'), join(resources, 'licenses/Vulkan.txt'));
}

/** The licenses of these projects, out of the page that Chromium shows for all of its own. */
export function licensesIn(page: string) {
  const found = new Map<string, string[]>();
  for (const project of PROJECTS) {
    const [, after] = page.split(`<span class="title">${project}</span>`);
    const text = after && /<pre>([^]*?)<\/pre>/.exec(after)?.[1];
    if (!text) throw new Error(`There is no license of ${project}`);
    found.set(text, [...(found.get(text) ?? []), project]);
  }
  return [...found]
    .map(([text, names]) => `${names.join(', ')}\n\n${plain(text)}\n`)
    .join('\n\n');
}

const SIGNS: NodeJS.Dict<string> = { amp: '&', gt: '>', lt: '<', quot: '"' };
const plain = (html: string) =>
  html
    .replace(/&(?:#x(\w+)|(\w+));/g, (whole, code?: string, name?: string) =>
      code
        ? String.fromCodePoint(parseInt(code, 16))
        : (SIGNS[name ?? ''] ?? whole)
    )
    .trim();

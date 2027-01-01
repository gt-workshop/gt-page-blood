/**
 * What the program for Linux is compiled and linked with: the libraries of
 * Debian 11, on every computer that builds it. A program that fits these also
 * runs on all newer systems, such as Ubuntu 20.04 and Red Hat 9. One that is
 * linked with the libraries of a newer system doesn't run on an older one.
 */
import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  globSync,
  lstatSync,
  mkdirSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { fetchAll, fileOf, keptFolder, type Download } from './downloads.ts';
import { run } from './run.ts';

/** Debian's archive as it was on that day. */
const DEBIAN = 'https://snapshot.debian.org/archive/debian/20261201T000000Z';
/** Draws the window, and becomes a part of the program because no system has it. */
const WGPU =
  'https://github.com/gfx-rs/wgpu-native/releases/download/v29.0.1.1';

/** What the window is made with. The rest of what the app needs is only looked for while it runs. */
const PACKAGES = `
  libc6 libc6-dev linux-libc-dev libgcc-s1 libgcc-10-dev
  libwayland-client0 libwayland-dev libxkbcommon0 libxkbcommon-dev
  libxcb1 libxcb1-dev libxcb-randr0 libxcb-randr0-dev libxcb-render0-dev
  libfreetype6 libfreetype-dev libharfbuzz0b libharfbuzz-dev
  libfontconfig1 libfontconfig-dev libdbus-1-3 libdbus-1-dev
`.match(/\S+/g)!;

/**
 * The names for a processor, and the hashes of what is downloaded: Debian's
 * list, which has the hashes of all packages, and the library above.
 */
const KINDS = {
  'linux-x64': {
    debian: 'amd64',
    name: 'x86_64',
    list: '891064916a002ad0f03e603bfeff0b4be55416c43c007aff9f796b8dbc6b2d1d',
    wgpu: '95a4d90c071005a98d03eab348beaa6b07e16eb00d1dcdb9f8348f75eb97ec5a',
  },
  'linux-arm64': {
    debian: 'arm64',
    name: 'aarch64',
    list: '762c657d18dfd7ec4d716791564d519b9b20d39a909df49835aa9925a4f48b4a',
    wgpu: '015fcdf1dbae82e614a783cc38017e5399ae0927a889fe9b69c9b664bc61b47a',
  },
};
type Kind = (typeof KINDS)[keyof typeof KINDS];
export type Linux = keyof typeof KINDS;

/** The compiler for this kind of Linux. The first time, it downloads 30 MB. */
export function linuxCompiler(computer: Linux): string {
  const kind = KINDS[computer];
  const folder = keptFolder([DEBIAN, WGPU, PACKAGES, kind], (folder) =>
    gather(folder, kind)
  );
  // Blood takes it for a Clang by this name.
  const compiler = join(folder, `${kind.name}-unknown-linux-gnu-clang`);
  writeFileSync(compiler, callOf(kind), { mode: 0o755 });
  chmodSync(compiler, 0o755);
  return compiler;
}

/** Fills a folder as if it were the root of a system. */
function gather(folder: string, { debian, name, list, wgpu }: Kind) {
  const at = (path: string) => join(folder, path);
  const downloads = at('downloads');
  mkdirSync(downloads);
  const packages = gunzipSync(
    fetchAll(downloads, [
      {
        url: `${DEBIAN}/dists/bullseye/main/binary-${debian}/Packages.gz`,
        sha256: list,
      },
      { url: `${WGPU}/wgpu-linux-${name}-release.zip`, sha256: wgpu },
    ])[0]!
  ).toString();
  const wanted = packagesIn(packages, PACKAGES);
  fetchAll(downloads, wanted);
  for (const { url } of wanted) {
    const file = join(downloads, fileOf(url));
    const data = execFileSync('ar', ['p', file, 'data.tar.xz'], {
      maxBuffer: 1 << 30,
    });
    execFileSync('tar', ['-xJf', '-', '-C', folder], { input: data });
  }
  mkdirSync(at('wgpu'));
  const zip = join(downloads, `wgpu-linux-${name}-release.zip`);
  run('unzip', ['-q', zip, 'include/*', 'lib/*.a', '-d', at('wgpu')]);
  rmSync(downloads, { recursive: true });
  // Links that start at the root have to lead to this one.
  for (const file of globSync('**/*', { cwd: folder }).map(at)) {
    if (!lstatSync(file).isSymbolicLink()) continue;
    const to = readlinkSync(file);
    if (!to.startsWith('/')) continue;
    rmSync(file);
    symlinkSync(relative(dirname(file), join(folder, to)), file);
  }
}

/** Where the packages with these names are, and their hashes. */
export function packagesIn(list: string, names: string[]): Download[] {
  const found = new Map<string, Download>();
  for (const one of list.split('\n\n')) {
    const field = (name: string) =>
      new RegExp(`^${name}: (.+)$`, 'm').exec(one)?.[1] ?? '';
    const name = field('Package');
    if (names.includes(name))
      found.set(name, {
        url: `${DEBIAN}/${field('Filename')}`,
        sha256: field('SHA256'),
      });
  }
  return names.map((name) => {
    const one = found.get(name);
    if (!one) throw new Error(`Debian has no package ${name}`);
    return one;
  });
}

/** Calls Clang with the folder that the script lies in. */
function callOf({ name }: Kind) {
  const headers = [
    'wgpu/include',
    'usr/include/freetype2',
    'usr/include/harfbuzz',
    'usr/include/dbus-1.0',
    `usr/lib/${name}-linux-gnu/dbus-1.0/include`,
  ];
  return `#!/bin/sh
root=$(cd "$(dirname "$0")" && pwd)
exec "${clang()}" --target=${name}-unknown-linux-gnu --sysroot="$root" \\
  -fuse-ld=lld -Wno-unused-command-line-argument -DUI_LINUX_HAS_WGPU=1 \\
  ${headers.map((path) => `-I"$root/${path}"`).join(' ')} \\
  -L"$root/wgpu/lib" "$@"
`;
}

/** Apple's own Clang can't link for Linux. */
function clang() {
  const own = [
    '/opt/homebrew/opt/llvm/bin/clang',
    '/usr/local/opt/llvm/bin/clang',
  ];
  const found = own.find((path) => existsSync(path));
  if (!found && process.platform === 'darwin')
    throw new Error('Run `brew install llvm lld` to build for Linux on a Mac.');
  return found ?? 'clang';
}

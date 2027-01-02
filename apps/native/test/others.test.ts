/** The installers for Windows and Linux, and what the program for Linux is made with. Nothing here is downloaded. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { pathToFileURL } from 'node:url';
import type { Configuration } from 'electron-builder';
import { LINUX_PROGRAM } from '../build/about.ts';
import { fetchAll } from '../build/downloads.ts';
import { licensesIn } from '../build/driver.ts';
import { app as native } from '../build/folders.ts';
import { writeIcon } from '../build/icon.ts';
import { packagesIn } from '../build/linux.ts';
import { buildOtherInstallers } from '../build/other-installers.ts';
import type { Computer } from '../build/program.ts';

function folder(t: TestContext) {
  const path = mkdtempSync(join(tmpdir(), 'gt-page-others-'));
  t.after(() => rmSync(path, { recursive: true }));
  return path;
}

/** The installers with the names that the Electron app looks for, and what electron-builder was told to make them. */
const INSTALLERS: [Computer, string[]][] = [
  ['win32-x64', ['GT-Page-Windows.exe', 'latest.yml']],
  [
    'linux-x64',
    ['GT-Page-Linux-x64.AppImage', 'GT-Page-Linux-x64.deb', 'latest-linux.yml'],
  ],
  [
    'linux-arm64',
    [
      'GT-Page-Linux-arm64.AppImage',
      'GT-Page-Linux-arm64.deb',
      'latest-linux-arm64.yml',
    ],
  ],
];
async function configFor(t: TestContext, computer: Computer, files: string[]) {
  const output = folder(t);
  let told: Configuration = {};
  await buildOtherInstallers('/made/up', computer, output, async (options) => {
    assert.equal(options.prepackaged, '/made/up');
    assert.equal(options.publish, 'never');
    assert.equal(options.projectDir, native);
    told = options.config as Configuration;
    for (const file of files)
      writeFileSync(join(told.directories!.output!, file), 'version: 1.1.0\n');
    return [];
  });
  assert.deepEqual(readdirSync(output).sort(), files.toSorted());
  return { ...told, list: readFileSync(join(output, files.at(-1)!), 'utf8') };
}

test('an installed Electron app finds the installers under its names', async (t) => {
  for (const [computer, files] of INSTALLERS) {
    const config = await configFor(t, computer, files);
    assert.equal(config.appId, 'com.generaltranslation.page');
    // Debian and Windows would take an app with another name for a new one.
    assert.deepEqual(config.extraMetadata, { name: 'gt-page-desktop' });
    const { icon } = (computer === 'win32-x64' ? config.win : config.linux)!;
    assert.ok(existsSync(icon as string), computer);
  }
});

test('the window brings its icon along in each size that X11 shows', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'gt-page-icon-'));
  t.after(() => rmSync(folder, { recursive: true }));
  const file = readFileSync(writeIcon(join(folder, 'icon.argb')));
  let at = 0;
  for (const size of [16, 32, 48, 128]) {
    assert.deepEqual(
      [file.readUInt32LE(at), file.readUInt32LE(at + 4)],
      [size, size]
    );
    const color = (x: number, y: number) =>
      file.readUInt32LE(at + 8 + (y * size + x) * 4);
    // Nothing in the corners, white at the edge, and a dark globe in the middle.
    assert.equal(color(0, 0), 0);
    assert.equal(color(size / 2, Math.floor(size * 0.88)), 0xffffffff);
    const row = Array.from({ length: size }, (_, x) => color(x, size / 2));
    assert.ok(Math.min(...row.map((one) => one & 0xff)) < 100, `${size}`);
    at += 8 + size * size * 4;
  }
  assert.equal(at, file.length);
});

test('the lists keep the Electron app on systems that are too old for ours', async (t) => {
  for (const [computer, files] of INSTALLERS) {
    const { list } = await configFor(t, computer, files);
    const lowest = computer === 'win32-x64' ? '10.0.17763' : '5.4.0-0';
    assert.equal(list, `version: 1.1.0\nminimumSystemVersion: ${lowest}\n`);
  }
});

test('Debian installs what the program opens, and nothing for a browser', async (t) => {
  const { linux, deb } = await configFor(t, ...INSTALLERS[1]!);
  assert.equal(linux?.executableName, LINUX_PROGRAM);
  const needs = deb!.depends!.join('\n');
  for (const name of ['libvulkan1', 'libcurl4', 'libsecret-1-0', 'libssl3'])
    assert.match(needs, new RegExp(`(^|\\| )${name}( |$)`, 'm'), name);
  assert.doesNotMatch(needs, /libnss3|libatspi|libnotify/);
  assert.deepEqual(deb!.fpm!.slice(0, 2), ['--deb-suggests', 'libheif1']);
  for (const script of [deb!.afterInstall!, deb!.afterRemove!]) {
    const text = readFileSync(script, 'utf8');
    assert.match(text, /^#!\/bin\/sh\n/);
    // electron-builder knows these two and leaves every other one alone.
    for (const [, name] of text.matchAll(/\$\{(\w+)\}/g))
      assert.match(name!, /^(executable|sanitizedProductName)$/);
  }
});

test('the packages of Debian are found by their names', () => {
  const list = [
    'Package: libxcb1\nFilename: pool/x/libxcb1_1.deb\nSHA256: 11',
    'Package: libxcb1-dev\nFilename: pool/x/libxcb1-dev_1.deb\nSHA256: 22',
  ].join('\n\n');
  const [one, other] = packagesIn(list, ['libxcb1-dev', 'libxcb1']);
  assert.match(one!.url, /\/pool\/x\/libxcb1-dev_1\.deb$/);
  assert.deepEqual([one!.sha256, other!.sha256], ['22', '11']);
  assert.throws(() => packagesIn(list, ['libxcb']), /no package libxcb$/);
});

test('what comes along for Linux has its licenses', () => {
  const page = (names: string[]) =>
    names
      .map(
        (name) =>
          `<span class="title">${name}</span>\n<pre>\n${name[0]} &quot;&lt;&#x27;&amp;lt;</pre>`
      )
      .join('\n');
  const names = [
    'SPIRV-Headers',
    'Other',
    'SPIRV-Tools',
    'SwiftShader',
    'Vulkan API headers',
    'Vulkan Loader Components',
  ];
  // Two with the same words share them.
  assert.equal(
    licensesIn(page(names)).split('\n\n\n')[0],
    `SwiftShader, SPIRV-Headers, SPIRV-Tools\n\nS "<'&lt;`
  );
  assert.throws(() => licensesIn(page(names.slice(1))), /SPIRV-Headers$/);
});

test('a download that has changed is refused', (t) => {
  const from = folder(t);
  const into = folder(t);
  mkdirSync(join(from, 'pool'));
  const files = ['one.deb', 'two.deb'].map((name) => {
    writeFileSync(join(from, 'pool', name), name);
    return {
      url: pathToFileURL(join(from, 'pool', name)).href,
      sha256: createHash('sha256').update(name).digest('hex'),
    };
  });
  assert.deepEqual(fetchAll(into, files).map(String), ['one.deb', 'two.deb']);
  writeFileSync(join(from, 'pool/two.deb'), 'another');
  assert.throws(() => fetchAll(into, files), /two\.deb isn’t what it was/);
});

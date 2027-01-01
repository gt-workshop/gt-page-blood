/**
 * Installs what `pnpm package:desktop` has made for this computer, uses the
 * installed app unseen, and removes it again.
 *
 *   node test/installers.ts [FOLDER]
 *
 * It would take the place of an app that somebody has installed. So it only
 * does that on a computer that nobody works at, such as GitHub's.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  statSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { LINUX_PROGRAM, NAME } from '../build/about.ts';
import { app as native, dist } from '../build/folders.ts';
import { run } from '../build/run.ts';

if (!process.env.CI)
  throw new Error('This installs GT Page, so it only runs where CI is set.');
const folder = resolve(process.argv[2] ?? join(dist, 'downloads'));
const work = mkdtempSync(join(tmpdir(), 'gt-page-installed-'));
const hasContent = (path: string) => assert.ok(statSync(path).size > 0, path);

/** Runs the smoke tests with the app in this folder, which `program` starts if its own one doesn't. */
function use(app: string, program = '') {
  const tests = ['--test', '--test-concurrency=1', 'test/smoke/*.test.ts'];
  execFileSync(process.execPath, tests, {
    cwd: native,
    env: { ...process.env, APP: app, PROGRAM: program },
    stdio: 'inherit',
  });
}

function onMac() {
  const volume = join(work, 'volume');
  const app = join(work, `${NAME}.app`);
  const image = join(folder, 'GT-Page-macOS.dmg');
  const unseen = ['-readonly', '-noautoopen', '-nobrowse'];
  mkdirSync(volume);
  run('hdiutil', ['attach', ...unseen, '-mountpoint', volume, image]);
  try {
    assert.equal(readlinkSync(join(volume, 'Applications')), '/Applications');
    for (const file of ['.DS_Store', '.background.tiff'])
      hasContent(join(volume, file));
    run('ditto', [join(volume, `${NAME}.app`), app]);
  } finally {
    run('hdiutil', ['detach', volume]);
  }
  run('codesign', ['--verify', '--deep', '--strict', app]);
  use(app);
}

async function onWindows() {
  const { LOCALAPPDATA, APPDATA, USERPROFILE } = process.env;
  const app = join(LOCALAPPDATA!, 'Programs/gt-page-desktop');
  const links = [
    join(APPDATA!, 'Microsoft/Windows/Start Menu/Programs', `${NAME}.lnk`),
    join(USERPROFILE!, 'Desktop', `${NAME}.lnk`),
  ];
  run(join(folder, 'GT-Page-Windows.exe'), ['/S']);
  hasContent(join(app, 'resources/app-update.yml'));
  for (const link of links) hasContent(link);
  use(app);
  // It goes on as a copy of itself, which takes away one thing after the other.
  run(join(app, `Uninstall ${NAME}.exe`), ['/S']);
  const left = () => [app, ...links].filter((path) => existsSync(path));
  for (let tries = 0; left().length; tries++) {
    assert.ok(tries < 60, `Still there: ${left().join(', ')}`);
    await pause(500);
  }
}

function onLinux() {
  const name = `GT-Page-Linux-${process.arch}`;
  const app = `/opt/${NAME}`;
  const command = `/usr/bin/${LINUX_PROGRAM}`;
  run('sudo', ['apt-get', 'install', '-qy', join(folder, `${name}.deb`)]);
  const kind = readFileSync(join(app, 'resources/package-type'), 'utf8');
  assert.equal(kind.trim(), 'deb');
  assert.equal(realpathSync(command), join(app, LINUX_PROGRAM));
  use(app);
  run('sudo', ['apt-get', 'purge', '-qy', 'gt-page-desktop']);
  for (const path of [app, command]) assert.ok(!existsSync(path), path);

  const image = join(folder, `${name}.AppImage`);
  // A file that was downloaded can't be started right away.
  chmodSync(image, 0o755);
  const options = { cwd: work, stdio: 'ignore' } as const;
  execFileSync(image, ['--appimage-extract'], options);
  const inside = join(work, 'squashfs-root');
  hasContent(join(inside, 'resources/app-update.yml'));
  use(inside, image);
}

const install = { darwin: onMac, win32: onWindows, linux: onLinux }[
  process.platform as string
];
assert.ok(install, `There is no installer for ${process.platform}`);
await install();

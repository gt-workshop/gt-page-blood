/**
 * An installed app finds its next version, gets it and is replaced by it, on
 * Windows and with both packages for Linux. Nothing has to be installed on a
 * Mac, so `test/smoke/update.test.ts` does this there.
 *
 * It would take the place of an app that somebody has installed. So it only
 * runs on a computer that nobody works at, such as GitHub's.
 */
import assert from 'node:assert/strict';
import {
  chmodSync,
  copyFileSync,
  cpSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { build, type Configuration } from 'electron-builder';
import { LINUX_PROGRAM, NAME } from '../../build/about.ts';
import { buildOtherInstallers } from '../../build/other-installers.ts';
import { HERE } from '../../build/program.ts';
import { run } from '../../build/run.ts';
import { APP, folderFor, phase, quit, start, tell } from '../smoke/door.ts';
import { serve } from '../smoke/shop.ts';
import { closeNext } from './programs.ts';

if (!process.env.CI)
  throw new Error('This installs GT Page, so it only runs where CI is set.');

/** How a system installs the app. */
type Kind = {
  /** The installer, and the list that says which version it has. */
  files: [installer: string, list: string];
  /** Installs a version, and gives what starts it. */
  install: (installer: string) => string;
};
const linux = `GT-Page-Linux-${process.arch}`;
const list = `latest-linux${process.arch === 'x64' ? '' : `-${process.arch}`}.yml`;
const KINDS: NodeJS.Dict<Kind[]> = {
  win32: [
    {
      files: ['GT-Page-Windows.exe', 'latest.yml'],
      install(installer) {
        run(installer, ['/S']);
        const programs = join(process.env.LOCALAPPDATA!, 'Programs');
        return join(programs, 'gt-page-desktop', `${NAME}.exe`);
      },
    },
  ],
  linux: [
    {
      files: [`${linux}.AppImage`, list],
      install(image) {
        // Where somebody has put it, under a name of their own.
        const own = join(image, '../../my apps/Page.AppImage');
        mkdirSync(join(own, '..'));
        copyFileSync(image, own);
        chmodSync(own, 0o755);
        return own;
      },
    },
    {
      files: [`${linux}.deb`, list],
      install(image) {
        run('sudo', ['apt-get', 'install', '-qy', image]);
        return `/opt/${NAME}/${LINUX_PROGRAM}`;
      },
    },
  ],
};

/** Packs another version of the app that was built. It looks for its next one at `url`. */
async function pack(version: string, url: string, work: string, out: string) {
  const app = join(work, version);
  const feed = { provider: 'generic', url } as const;
  cpSync(APP, app, { recursive: true });
  const about = join(app, 'resources/about.json');
  const own = JSON.parse(readFileSync(about, 'utf8'));
  writeFileSync(about, JSON.stringify({ ...own, version }));
  if (process.platform === 'win32')
    writeFileSync(join(app, 'resources/app-update.yml'), JSON.stringify(feed));
  await buildOtherInstallers(app, HERE, out, (options) => {
    const config = options.config as Configuration;
    const extraMetadata = { ...config.extraMetadata, version };
    return build({
      ...options,
      config: { ...config, publish: feed, extraMetadata },
    });
  });
}

for (const { files, install } of KINDS[process.platform] ?? [])
  test(`what ${files[0]} has installed is replaced by its next version`, async (t) => {
    const work = folderFor(t);
    const [first, shop, data] = ['first', 'shop', 'data'].map((name) =>
      join(work, name)
    ) as [string, string, string];
    const { asked, url } = await serve(t, shop);
    await pack('1.0.0', url, work, first);
    await pack('1.1.0', url, work, shop);

    const program = install(join(first, files[0]));
    const old = start(t, data, program);
    assert.equal(await old.tell('version'), '1.0.0');
    assert.equal(await old.tell('update check'), 'true');
    assert.match(await phase(data, /Available|Failed/), /Available/);
    assert.equal(await old.tell('update download'), 'true');
    assert.match(await phase(data, /Ready|Failed/), /Ready/);
    assert.equal(await old.tell('update restart'), 'true');
    assert.equal(await old.ended, 0);
    assert.deepEqual(
      asked,
      files.toReversed().map((file) => `GET /${file}`)
    );

    // The next one works with the same data, and is where the last one was. The
    // installer for Windows starts one that everybody sees.
    if (process.platform === 'win32') {
      await closeNext();
      start(t, data, program);
    }
    assert.equal(await tell(data, 'version'), '1.1.0');
    assert.equal(await tell(data, 'window'), 'true');
    assert.equal(await tell(data, 'update check'), 'true');
    assert.match(await phase(data, /Current|Available|Failed/), /Current/);
    assert.equal(await quit(data), 'true');
  });

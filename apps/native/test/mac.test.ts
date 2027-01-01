/** How the app for a Mac is put together, signed and packed. Nothing of this leaves this computer. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  accessSync,
  constants,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { Resvg } from '@resvg/resvg-js';
import { Arch, Platform, type CliOptions } from 'electron-builder';
import { updateConfig } from '../../desktop/scripts/updates.ts';
import { about, ID, idOf, NAME } from '../build/about.ts';
import { makeMacApp, signForHere } from '../build/mac-app.ts';
import { buildMacInstaller } from '../build/mac-installer.ts';
import { signApp, signerFrom } from '../build/mac-release.ts';
import type { Run } from '../build/run.ts';

/** For what needs the tools of a Mac. */
const onMac = { skip: process.platform !== 'darwin' };
const env = {
  GT_PAGE_MAC_SIGN_IDENTITY: 'Developer ID Application: Example (AB01234567)',
  GT_PAGE_MAC_NOTARY_PROFILE: 'example',
};
const signer = signerFrom(env);
const app = '/made/up/GT Page.app';
const DMG = 'GT-Page-macOS.dmg';
const ZIP = 'GT-Page-macOS-universal.zip';
const LIST = 'latest-mac.yml';

function folder(t: TestContext) {
  const path = mkdtempSync(join(tmpdir(), 'gt-page-mac-'));
  t.after(() => rmSync(path, { recursive: true }));
  return path;
}

test('a Mac knows the app by its old names', onMac, async (t: TestContext) => {
  const path = join(folder(t), `${NAME}.app`);
  const made = { ...about('release'), version: '1.2.3' };
  const feed = updateConfig('darwin', {});
  await makeMacApp(path, { program: '/usr/bin/true', about: made, feed });
  signForHere(path);
  execFileSync('codesign', ['--verify', '--deep', '--strict', path]);
  const contents = join(path, 'Contents');
  const plist = join(contents, 'Info.plist');
  const info = JSON.parse(
    execFileSync('plutil', ['-convert', 'json', '-o', '-', plist], {
      encoding: 'utf8',
    })
  );
  for (const [key, value] of Object.entries({
    CFBundleDisplayName: 'GT Page',
    CFBundleExecutable: 'GT Page',
    CFBundleIdentifier: 'com.generaltranslation.page',
    CFBundleShortVersionString: '1.2.3',
    CFBundleVersion: '1.2.3',
    LSMinimumSystemVersion: '14.4',
  }))
    assert.equal(info[key], value, key);
  assert.ok(existsSync(join(contents, 'MacOS', info.CFBundleExecutable)));
  // The updater of the Electron app starts this one with a program at this place.
  const opener = 'Frameworks/Squirrel.framework/Resources/ShipIt';
  accessSync(join(contents, opener), constants.X_OK);
  const icon = readFileSync(join(contents, 'Resources/GT.icns'));
  assert.equal(icon.toString('ascii', 0, 4), 'icns');
  assert.deepEqual(
    JSON.parse(
      readFileSync(join(contents, 'Resources/app-update.yml'), 'utf8')
    ),
    {
      provider: 'generic',
      url: 'https://gt.page/updates/',
      updaterCacheDirName: 'gt-page-desktop-updater',
    }
  );
});

test('only a release takes the name that secrets belong to', () => {
  assert.equal(idOf('release'), ID);
  assert.equal(idOf('local'), 'com.generaltranslation.page.local');
  assert.equal(idOf('development'), 'com.generaltranslation.page.dev');
});

test('a release needs a Developer ID and a login for Apple', () => {
  for (const identity of [
    '',
    '-',
    'Developer ID Application:',
    'Apple Development: Example (AB01234567)',
  ])
    assert.throws(
      () => signerFrom({ ...env, GT_PAGE_MAC_SIGN_IDENTITY: identity }),
      /GT_PAGE_MAC_SIGN_IDENTITY/
    );
  assert.throws(
    () => signerFrom({ ...env, GT_PAGE_MAC_NOTARY_PROFILE: ' ' }),
    /GT_PAGE_MAC_NOTARY_PROFILE/
  );
});

test('a release is signed, seen by Apple, and checked as another Mac will', () => {
  const calls: string[][] = [];
  signApp(app, signer, (program, args) => calls.push([program, ...args]));
  const zip = calls[1]?.at(-1);
  assert.ok(zip && basename(zip) === 'GT Page.zip' && !existsSync(zip));
  const identity = env.GT_PAGE_MAC_SIGN_IDENTITY;
  assert.deepEqual(
    calls.map((call) => call.join(' ')),
    [
      `codesign --force --sign ${identity} --options runtime --timestamp ${app}`,
      `ditto -c -k --keepParent ${app} ${zip}`,
      `xcrun notarytool submit ${zip} --keychain-profile example --wait`,
      `xcrun stapler staple ${app}`,
      `lipo ${app}/Contents/MacOS/GT Page -verify_arch x86_64 arm64`,
      `codesign --verify --deep --strict ${app}`,
      `xcrun stapler validate ${app}`,
      `spctl --assess --type execute ${app}`,
    ]
  );
  // The first one that says no ends it.
  for (const [at, [refusing]] of calls.entries()) {
    let heard = 0;
    const refuse: Run = (program) => {
      if (heard++ === at) throw new Error(`${program} says no`);
    };
    assert.throws(
      () => signApp(app, signer, refuse),
      new RegExp(`${refusing} says no`)
    );
    assert.equal(heard, at + 1);
  }
});

test('the disk image shows where to put the app', onMac, async (t) => {
  const output = folder(t);
  const files = await buildMacInstaller(app, '1.2.3', output, undefined, {
    run: () => assert.fail('nothing is signed'),
    pack: async (options) => {
      assert.deepEqual(options.targets, Platform.MAC.createTarget('dmg'));
      pack(options);
    },
  });
  assert.deepEqual(files, [join(output, DMG)]);
  assert.deepEqual(readdirSync(output), [DMG]);
});

test(
  'a release comes with the next version for those who have the app',
  onMac,
  async (t) => {
    const output = folder(t);
    const calls: string[][] = [];
    const files = await buildMacInstaller(app, '1.2.3', output, signer, {
      run: (program, args) => {
        calls.push([program, ...args]);
        if (program === 'ditto') writeFileSync(args.at(-1)!, 'update');
      },
      pack: async (options) => {
        const universal = Platform.MAC.createTarget('dmg', Arch.universal);
        assert.deepEqual(options.targets, universal);
        pack(options);
      },
    });
    // The list comes last, so that it never names a file that isn't there.
    assert.deepEqual(
      files,
      [DMG, ZIP, LIST].map((name) => join(output, name))
    );
    assert.deepEqual(readdirSync(output).sort(), [DMG, ZIP, LIST].sort());
    const image = calls[0]?.at(-1);
    const zip = calls.at(-1)?.at(-1);
    assert.ok(image && basename(image) === DMG && zip && basename(zip) === ZIP);
    assert.deepEqual(
      calls.map((call) => call.join(' ')),
      [
        `codesign --sign ${signer.identity} --timestamp ${image}`,
        `xcrun notarytool submit ${image} --keychain-profile example --wait`,
        `xcrun stapler staple ${image}`,
        `xcrun stapler validate ${image}`,
        `spctl --assess --type open --context context:primary-signature ${image}`,
        `ditto -c -k --sequesterRsrc --keepParent ${app} ${zip}`,
      ]
    );
    const { releaseDate, ...list } = JSON.parse(
      readFileSync(join(output, LIST), 'utf8')
    );
    assert.ok(Date.parse(releaseDate));
    const [{ sha512, ...file }] = list.files;
    assert.deepEqual(
      { ...list, files: [file] },
      {
        version: '1.2.3',
        files: [{ url: ZIP, size: 6 }],
        minimumSystemVersion: '23.4.0',
      }
    );
    assert.equal(Buffer.from(sha512, 'base64').length, 64);
  }
);

test(
  'a refused disk image leaves the last release as it was',
  onMac,
  async (t) => {
    const output = folder(t);
    const last = join(output, DMG);
    writeFileSync(last, 'old');
    await assert.rejects(
      buildMacInstaller(app, '1.2.3', output, signer, {
        run: (program) => {
          if (program === 'spctl') throw new Error('Refused');
        },
        pack: async (options) => pack(options),
      }),
      /Refused/
    );
    assert.deepEqual(readdirSync(output), [DMG]);
    assert.equal(readFileSync(last, 'utf8'), 'old');
  }
);

/** Stands for electron-builder: looks at what it is told, and leaves a file. */
function pack({ prepackaged, config, publish }: CliOptions) {
  assert.equal(prepackaged, app);
  assert.equal(publish, 'never');
  assert.ok(config && typeof config === 'object' && config.directories?.output);
  const { dmg } = config;
  assert.ok(dmg?.background && dmg.contents && dmg.iconSize);
  assert.equal(dmg.artifactName, DMG);
  assert.equal(dmg.title, 'Install GT Page');
  const [from, to] = dmg.contents;
  assert.ok(from?.type === 'file' && !from.path);
  assert.ok(to?.type === 'link' && to.path === '/Applications');
  assert.ok(from.x < to.x && from.y === to.y);
  // Nothing of the picture is where Finder draws the icons and their names.
  const picture = drawn(readFileSync(dmg.background));
  const half = dmg.iconSize / 2;
  for (const { x, y } of [from, to])
    assert.ok(!picture.hasInk(x - half, y - half, x + half, y + half + 24));
  // Without its font it would leave out the heading and what to do.
  assert.ok(picture.hasInk(0, 0, picture.width / 2, 90), 'heading');
  assert.ok(picture.hasInk(0, 90, picture.width / 2, 150), 'what to do');
  writeFileSync(join(config.directories.output, DMG), 'image');
}

function drawn(png: Buffer) {
  const [width, height] = [png.readUInt32BE(16), png.readUInt32BE(20)];
  const { pixels } = new Resvg(
    `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">` +
      `<image width="${width}" height="${height}" xlink:href="data:image/png;base64,${png.toString('base64')}"/></svg>`,
    { font: { loadSystemFonts: false } }
  ).render();
  const hasInk = (left: number, top: number, right: number, bottom: number) => {
    for (let y = top; y < bottom; y++) {
      const row = pixels.subarray(
        (y * width + left) * 4,
        (y * width + right) * 4
      );
      if (row.some((value) => value < 128)) return true;
    }
    return false;
  };
  return { width, hasInk };
}

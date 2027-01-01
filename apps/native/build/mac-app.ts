/** The folder that a Mac shows as an app. */
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { idOf, NAME, type About } from './about.ts';
import { writeIcon } from './icon.ts';
import { LOWEST_MACOS } from './program.ts';
import { writeResources } from './resources.ts';
import { run } from './run.ts';

/**
 * The languages that the Electron app names. GT Page speaks English, but the
 * system's own panels and menus speak the person's language if it is here.
 */
const LANGUAGES =
  'en af am ar bg bn ca cs da de el en_GB es es_419 et fa fi fil fr gu he hi hr hu id it ja kn ko lt lv ml mr ms nb nl ' +
  'pl pt_BR pt_PT ro ru sk sl sr sv sw ta te th tr uk ur vi zh_CN zh_TW';

export function infoOf(version: string, id: string) {
  return {
    CFBundleDevelopmentRegion: 'en',
    CFBundleDisplayName: NAME,
    CFBundleExecutable: NAME,
    CFBundleIconFile: 'GT.icns',
    CFBundleIdentifier: id,
    CFBundleInfoDictionaryVersion: '6.0',
    CFBundleLocalizations: LANGUAGES.split(' '),
    CFBundleName: NAME,
    CFBundlePackageType: 'APPL',
    CFBundleShortVersionString: version,
    CFBundleVersion: version,
    LSApplicationCategoryType: 'public.app-category.productivity',
    LSMinimumSystemVersion: LOWEST_MACOS,
    // For a listener and for tests on this computer. Everything else has to be encrypted.
    NSAppTransportSecurity: { NSAllowsLocalNetworking: true },
    NSHighResolutionCapable: true,
    NSPrincipalClass: 'NSApplication',
    // The app opens its own window, whatever was open when it ended.
    NSQuitAlwaysKeepsWindows: false,
    // Macs with two graphics processors stay on the one that saves power.
    NSSupportsAutomaticGraphicsSwitching: true,
  };
}

export type MacApp = {
  /** The compiled program. */
  program: string;
  about: About;
  /** Only tests have a name of their own, and something else to say to the system. */
  id?: string;
  info?: object;
  /** What `updateConfig` gives, for an app that gets new versions. */
  feed?: string;
};

/** Makes the app at this path, which nobody has signed yet. */
export function makeMacApp(path: string, made: MacApp) {
  const { about, program, id = idOf(about.build), feed } = made;
  const contents = join(path, 'Contents');
  const resources = join(contents, 'Resources');
  rmSync(path, { recursive: true, force: true });
  mkdirSync(join(contents, 'MacOS'), { recursive: true });
  cpSync(program, join(contents, 'MacOS', NAME));
  writeResources(resources, about);
  if (feed) writeFileSync(join(resources, 'app-update.yml'), feed);
  writeIcon(join(resources, 'GT.icns'));
  const info = JSON.stringify({ ...infoOf(about.version, id), ...made.info });
  const plist = join(contents, 'Info.plist');
  execFileSync('plutil', ['-convert', 'xml1', '-o', plist, '-'], {
    input: info,
  });
}

/** Signs an app for this computer. Other Macs refuse to open it. */
export function signForHere(path: string) {
  run('codesign', ['--force', '--sign', '-', path]);
}

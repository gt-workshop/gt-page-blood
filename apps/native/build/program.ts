/** Compiles the program of the app, which is `app.native.main` in `packages`. */
import { join } from 'node:path';
import { LINUX_PROGRAM, NAME } from './about.ts';
import { root } from './folders.ts';
import { linuxCompiler } from './linux.ts';
import { run, runWith } from './run.ts';

/** The oldest macOS that Blood can build for, and the kernel that it has. */
export const LOWEST_MACOS = '14.4';
export const LOWEST_DARWIN = '23.4.0';

/** The names that Blood has for these computers. */
const TARGETS = {
  'darwin-arm64': 'macos-arm64',
  'darwin-x64': 'macos-x64',
  'win32-x64': 'windows-x64',
  'linux-x64': 'linux-x64',
  'linux-arm64': 'linux-arm64',
};
/** Macs of both kinds count as one more, which runs one program with a part for each. */
export type Computer = keyof typeof TARGETS | 'darwin-universal';

/** What this computer is. */
export const HERE = `${process.platform}-${process.arch}` as Computer;

/** Where the program is in an app for this computer. */
export function programIn(app: string) {
  if (process.platform === 'darwin') return join(app, 'Contents/MacOS', NAME);
  const isWindows = process.platform === 'win32';
  return join(app, isWindows ? `${NAME}.exe` : LINUX_PROGRAM);
}

/**
 * Builds the packages as they are now. `ALONE=app.native pnpm build` builds
 * this one as it is now, and the last commit of all others.
 */
export function compile(computer: Computer, out: string) {
  if (computer === 'darwin-universal') return compileUniversal(out);
  const target = TARGETS[computer];
  if (!target) throw new Error(`GT Page doesn’t run on ${computer}.`);
  const settings: NodeJS.ProcessEnv = {
    MACOSX_DEPLOYMENT_TARGET: LOWEST_MACOS,
  };
  // Blood builds for the processors of the last ten years, and every Mac with
  // `LOWEST_MACOS` has one. Windows and Linux also run on older ones and on a
  // Raspberry Pi 4. The app isn't any slower when it is built for all of them.
  if (!computer.startsWith('darwin')) settings.BLOOD_CPU = 'generic';
  if (computer === 'linux-x64' || computer === 'linux-arm64') {
    settings.BLOOD_CC = linuxCompiler(computer);
    // Blood would pack addresses in a way that only newer systems can read.
    settings.BLOOD_NO_RELR = '1';
  }
  const packages = [
    join(root, 'scripts/alone.mjs'),
    process.env.ALONE ?? 'all',
  ];
  const build = ['blood', 'build', 'app.native.main', '--target', target];
  runWith(settings, process.execPath, [...packages, ...build, '-o', out]);
}

function compileUniversal(out: string) {
  const parts = (['darwin-arm64', 'darwin-x64'] as const).map((computer) => {
    const part = `${out}-${computer}`;
    compile(computer, part);
    return part;
  });
  run('lipo', ['-create', ...parts, '-output', out]);
}

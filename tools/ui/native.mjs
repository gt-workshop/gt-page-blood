// Builds small programs in Objective-C with our `ui`, which try in a window that nobody sees what a Mac does with one.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { layOut } from './ui.mjs';

/** Where `pnpm alone` has laid out our `ui` if this is its folder. */
const LAID_OUT = fileURLToPath(new URL('../../ui', import.meta.url));

const FRAMEWORKS =
  'Cocoa Metal QuartzCore CoreText ImageIO UniformTypeIdentifiers Carbon CoreVideo IOSurface'.split(
    ' '
  );

/** The folder with our `ui`. Without `pnpm alone`, that is a new one in this empty folder. */
export function uiIn(dir) {
  if (existsSync(LAID_OUT)) return join(LAID_OUT, 'ui');
  layOut(join(dir, 'ui'));
  return join(dir, 'ui/ui');
}

/**
 * Builds a program from these files in an empty folder, runs it, and gives the lines that it prints. `home` is where it looks
 * for the person's settings instead.
 */
export function linesOf(dir, sources, home) {
  const ui = uiIn(dir);
  const own = ['shell_mac.m', 'metal_mac.m', 'a11y_mac.m'];
  const out = join(dir, 'program');
  execFileSync('xcrun', [
    ...['clang', '-std=c23', '-fobjc-arc', '-Wall', '-Wextra', '-Werror'],
    ...['-I', ui, '-I', join(ui, 'mac')],
    ...[...sources, ...own.map((name) => join(ui, 'mac', name))],
    ...FRAMEWORKS.flatMap((name) => ['-framework', name]),
    ...['-o', out],
  ]);
  const env = home ? { ...process.env, CFFIXED_USER_HOME: home } : process.env;
  return execFileSync(out, { encoding: 'utf8', env }).trim().split('\n');
}

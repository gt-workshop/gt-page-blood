/** Opens an app that was built for this computer. */
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { NAME } from './about.ts';
import { LINUX_PROGRAM } from './app.ts';

/** Where the program is in each of them. */
const PROGRAMS: Partial<Record<NodeJS.Platform, string>> = {
  darwin: join('Contents/MacOS', NAME),
  win32: `${NAME}.exe`,
};

/** Starts it with what this script was started with, and waits until it is closed. */
export function open(path: string) {
  const program = join(path, PROGRAMS[process.platform] ?? LINUX_PROGRAM);
  const { status, error } = spawnSync(program, process.argv.slice(2), {
    stdio: 'inherit',
  });
  if (error) throw error;
  process.exitCode = status ?? 1;
}

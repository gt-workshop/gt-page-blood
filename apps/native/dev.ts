/**
 * Builds the app as it is now and opens it. What it is started with goes on
 * to the app, such as `pnpm dev --safe`.
 */
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { NAME } from './build/about.ts';
import { LINUX_PROGRAM, makeFolder, makeLocalMacApp } from './build/app.ts';
import { HERE } from './build/program.ts';

const program = () => {
  if (process.platform === 'darwin')
    return join(makeLocalMacApp(HERE, 'development'), 'Contents/MacOS', NAME);
  const isWindows = process.platform === 'win32';
  return join(makeFolder(HERE), isWindows ? `${NAME}.exe` : LINUX_PROGRAM);
};
const { status } = spawnSync(program(), process.argv.slice(2), {
  stdio: 'inherit',
});
process.exitCode = status ?? 1;

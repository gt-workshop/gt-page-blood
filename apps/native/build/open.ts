/** Opens an app that was built for this computer. */
import { spawnSync } from 'node:child_process';
import { programIn } from './program.ts';

/** Starts it with what this script was started with, and waits until it is closed. */
export function open(app: string) {
  const { status, error } = spawnSync(programIn(app), process.argv.slice(2), {
    stdio: 'inherit',
  });
  if (error) throw error;
  process.exitCode = status ?? 1;
}

/** Runs another program. */
import { execFileSync } from 'node:child_process';

export type Run = (program: string, args: string[]) => void;

/** Fails when the program does. What it says goes to the terminal. */
export const run: Run = (program, args) => runWith({}, program, args);

/** The same with other settings in its environment, or without some of ours. */
export function runWith(
  settings: NodeJS.ProcessEnv,
  program: string,
  args: string[]
) {
  const env = { ...process.env, ...settings };
  execFileSync(program, args, { env, stdio: ['ignore', 'inherit', 'inherit'] });
}

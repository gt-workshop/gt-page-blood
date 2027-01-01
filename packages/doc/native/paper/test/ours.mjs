// Asks the trial program where the parts of documents go.
import { execFile, execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { root } from '../../../../lines/native/test/ours.mjs';
import { app, SHEETS } from './chrome.mjs';

/** Builds the program, and puts the fonts and styles of the app beside it. */
export function build() {
  const dir = mkdtempSync(join(tmpdir(), 'paper-'));
  const fonts = join(app, 'public/fonts');
  for (const name of readdirSync(fonts))
    if (name.endsWith('.woff2')) copyFileSync(join(fonts, name), join(dir, name));
  for (const [name, path] of Object.entries(SHEETS))
    copyFileSync(join(app, path), join(dir, name));
  const program = join(dir, 'trial');
  const args = ['build', 'doc.native.paper.trial.main', '-o', program];
  execFileSync(process.env.BLOOD ?? 'blood', args, {
    cwd: root,
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  return { dir, program };
}

/** The answers to some questions. */
export async function ask({ dir, program }, questions) {
  const file = join(dir, `questions-${Math.random()}.txt`);
  const lines = questions.map((question) => JSON.stringify(question));
  writeFileSync(file, lines.join('\n'));
  const { stdout, stderr } = await promisify(execFile)(program, [dir, file], {
    maxBuffer: 1 << 30,
  });
  if (stderr) console.error(stderr);
  return stdout.trim().split('\n').map((line) => JSON.parse(line));
}

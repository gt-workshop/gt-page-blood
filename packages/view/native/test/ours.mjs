// Plays sessions in our own window, which nobody sees, and says what it shows after every step, as chrome.mjs does.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from '../../../../tools/bloodjs/kept.mjs';

export const root = fileURLToPath(new URL('../../../..', import.meta.url));

/** Builds the program that plays, and gives a function that plays sessions with it. */
export function player() {
  const dir = mkdtempSync(join(tmpdir(), 'view-native-'));
  process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
  const program = join(dir, 'play');
  build(
    process.env.BLOOD ?? 'blood',
    ['build', 'view.native.trial.main', '--dev', '-o', program],
    { cwd: root }
  );
  return (sessions) => {
    const file = join(dir, 'sessions.txt');
    writeFileSync(
      file,
      sessions.map((session) => JSON.stringify(session)).join('\n')
    );
    const said = execFileSync(
      program,
      [file, join(root, 'apps/page/public/fonts')],
      { encoding: 'utf8', maxBuffer: 1 << 30, timeout: 100_000 }
    );
    return said
      .trimEnd()
      .split('\n')
      .map((line) => JSON.parse(line));
  };
}

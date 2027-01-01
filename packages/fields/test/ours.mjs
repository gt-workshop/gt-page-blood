// Plays sessions with `fields`, and says what each field holds after every step, as chrome.mjs does.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from '../../../tools/bloodjs/kept.mjs';
import { root } from '../../lines/native/test/ours.mjs';

/** Builds the program that plays, and gives a function that plays sessions with it. */
export function player() {
  const dir = mkdtempSync(join(tmpdir(), 'fields-'));
  process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
  const program = join(dir, 'play');
  build(
    process.env.BLOOD ?? 'blood',
    ['build', 'fields.trial.main', '--dev', '-o', program],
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
      { encoding: 'utf8', maxBuffer: 1 << 30, timeout: 600_000 }
    );
    return said
      .trimEnd()
      .split('\n')
      .map((line) => JSON.parse(line));
  };
}

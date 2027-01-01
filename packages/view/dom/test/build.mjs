// Builds the program that the tests talk to.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after } from 'node:test';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../../../..', import.meta.url));

/** The folder with the program's modules, which is there until the tests are done. */
export function build(name) {
  const dir = mkdtempSync(join(tmpdir(), `view-dom-${name}-`));
  after(() => rmSync(dir, { recursive: true }));
  execFileSync(
    join(root, 'tools/bloodjs/bloodjs'),
    ['build', 'view.dom.trial', '--emit', 'js', '--fast', '-o', dir],
    { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] }
  );
  return dir;
}

// Scroll bars that stay, in the browser of a test. A Mac has them for people with a mouse, and other systems always do.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * What starts the browser at this path with such bars. They are a setting of a Mac, which a program also takes as an argument
 * that counts for nobody else. Playwright refuses it, so a script adds it. The browser also takes its value for an address,
 * which it can't find then.
 */
export function withBars(path) {
  if (process.platform !== 'darwin') return path;
  const folder = mkdtempSync(join(tmpdir(), 'with-bars-'));
  process.on('exit', () => rmSync(folder, { recursive: true, force: true }));
  const script = join(folder, 'browser.sh');
  const text = `#!/bin/sh\nexec '${path}' -AppleShowScrollBars Always "$@"\n`;
  writeFileSync(script, text, { mode: 0o755 });
  return script;
}

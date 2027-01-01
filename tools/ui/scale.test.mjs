import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { layOut } from './ui.mjs';

// The desktop puts pixel on pixel when a picture has exactly as many as the window has on the screen, and makes it soft otherwise.
test('a window on Wayland has as many pixels as on the screen', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'scale-'));
  t.after(() => rmSync(dir, { recursive: true }));
  layOut(join(dir, 'ui'));
  const source = fileURLToPath(new URL('scale.c', import.meta.url));
  const program = join(dir, 'program');
  const warnings = ['-Wall', '-Wextra', '-Werror'];
  const headers = join(dir, 'ui/ui/linux');
  execFileSync('clang', [
    ...['-std=c23', ...warnings, '-I', headers, source],
    ...['-lm', '-o', program],
  ]);
  const lines = execFileSync(program, { encoding: 'utf8' }).trim().split('\n');
  assert.deepEqual(lines, [
    '125 %: 1375x950 pixels for 1100x760',
    'an odd size at 125 %: 1251x879 pixels for 1001x703',
    'half a pixel at 110 %: 1524x776 pixels for 1385x705',
    '190 %: 2632x1340 pixels for 1385x705',
    'zoomed to 110 % at 125 %: 1725x1126 pixels for 1380x901',
    'zoomed to 500 % at 150 %: 2075x1308 pixels for 1383x872',
    'only whole scales: leaves it alone',
  ]);
});

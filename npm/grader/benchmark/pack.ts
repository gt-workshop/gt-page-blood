import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Skip lifecycle hooks so the archives contain the build we just timed.
function pack(cwd: string, archive: string) {
  const { size, files }: { size: number; files: { path: string }[] } =
    JSON.parse(
      execFileSync(
        'pnpm',
        ['pack', '--ignore-scripts', '--json', '--out', archive],
        {
          cwd,
          encoding: 'utf8',
        }
      )
    );
  if (!files.some(({ path }) => path === 'dist/index.js'))
    throw new Error('Missing built entry point in ' + cwd);
  // System tar's -O streams just the published files, excluding headers and padding.
  const contents = execFileSync('tar', ['-xOzf', archive], {
    maxBuffer: 64 * 1024 * 1024,
  });
  return { packedBytes: size, unpackedBytes: contents.length };
}

export function packageSizes() {
  const dir = mkdtempSync(join(tmpdir(), 'gt-grader-size-'));
  try {
    return {
      'gt-grader': pack('.', join(dir, 'grader.tgz')),
      '@gt-grader/core': pack('../core', join(dir, 'core.tgz')),
      '@gt-grader/en': pack('../en', join(dir, 'en.tgz')),
      '@gt-grader/en-us': pack('../en_us', join(dir, 'en-us.tgz')),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// Lints our JavaScript and TypeScript, and checks the format of that and of our texts and settings. The websites have
// settings of their own: `pnpm --filter gt-page-web lint`.
//
//   pnpm lint:js                     everything outside of apps
//   pnpm lint:js packages/doc        only these folders
//   pnpm lint:fix packages/doc       puts right what it can, and says what is left
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const CODE = ['npm', 'packages', 'scripts', 'tools'];
const texts = () => [
  '.changeset',
  '.github',
  ...readdirSync(root).filter((name) => /\.(?:json|md)$/.test(name)),
];

/** Says what is wrong in these folders. Gives whether everything is right. */
export function lint(folders = [], { isFix = false } = {}) {
  const run = (name, ...args) => {
    const { error, status } = spawnSync(
      join(root, 'node_modules/.bin', name),
      ['--no-error-on-unmatched-pattern', ...args],
      { cwd: root, stdio: 'inherit' }
    );
    if (error)
      throw new Error('Run `pnpm install --frozen-lockfile` first', {
        cause: error,
      });
    return status === 0;
  };
  const code = folders.length ? folders : CODE;
  const all = folders.length ? folders : [...CODE, ...texts()];
  const isSound = run(
    'oxlint',
    '--deny-warnings',
    ...code,
    ...(isFix ? ['--fix'] : [])
  );
  const isNeat = run('oxfmt', isFix ? '--write' : '--check', ...all);
  return isSound && isNeat;
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const folders = args.filter((arg) => arg !== '--fix');
  const isFix = args.includes('--fix');
  if (!lint(folders, { isFix })) {
    if (!isFix)
      console.error(
        ['pnpm lint:fix', ...folders, 'puts much of it right'].join(' ')
      );
    process.exitCode = 1;
  }
}

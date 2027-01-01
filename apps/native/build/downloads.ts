/** What a build needs from others, which is downloaded once and then kept on this computer. */
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { run } from './run.ts';

/** A file at an address, and the hash that it has to have. */
export type Download = { url: string; sha256: string };

export const fileOf = (url: string) => url.slice(url.lastIndexOf('/') + 1);

/** Downloads files into a folder, and gives what is in them. Fails when one isn't what was expected. */
export function fetchAll(folder: string, files: Download[]): Buffer[] {
  const calls = files.map(({ url }) => [
    '-fsSL',
    '-m',
    '300',
    '-A',
    'curl',
    '-o',
    join(folder, fileOf(url)),
    url,
  ]);
  run('curl', [
    '--parallel',
    ...calls.flatMap((call, at) => (at ? ['--next', ...call] : call)),
  ]);
  return files.map(({ url, sha256 }) => {
    const data = readFileSync(join(folder, fileOf(url)));
    if (createHash('sha256').update(data).digest('hex') !== sha256)
      throw new Error(`${url} isn’t what it was`);
    return data;
  });
}

/** A folder for what is described by `wanted`. `fill` only has to do so the first time. */
export function keptFolder(wanted: unknown, fill: (folder: string) => void) {
  const text = JSON.stringify(wanted);
  const key = createHash('sha256').update(text).digest('hex').slice(0, 16);
  const cache = process.env.GT_PAGE_CACHE ?? join(homedir(), '.cache/gt-page');
  const folder = join(cache, 'linux', key);
  if (existsSync(folder)) return folder;
  mkdirSync(dirname(folder), { recursive: true });
  // It only gets its name once everything is there.
  const work = mkdtempSync(`${folder}-`);
  try {
    fill(work);
    renameSync(work, folder);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  return folder;
}

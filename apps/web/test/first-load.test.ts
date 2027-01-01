/**
 * What somebody waits for who opens GT Page: its HTML, and the scripts that
 * this asks for right away. On a slow connection, each kB of them is another
 * 5 ms until the first key does something.
 *
 *   node build.ts page && node test/first-load.test.ts --accept
 *
 * makes what there is now the new measure, in `first-load.json`.
 */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { brotliCompressSync } from 'node:zlib';
import { bundle } from '../build/scripts.ts';
import type { Files } from '../build/site.ts';
import { site } from '../page/site.ts';
import { linked, visit } from './visit.ts';

type Load = {
  /** Bytes with Brotli. */
  html: number;
  scripts: number;
  /** The modules in the scripts, in bytes before names are shortened. */
  parts: Record<string, number>;
};

const RECORD = join(import.meta.dirname, 'first-load.json');
const ABOUT =
  'What somebody waits for who opens GT Page, in bytes with Brotli, and the modules in the scripts, in bytes before names are shortened. `pnpm check web` fails once html and scripts together are over the limit.';
const HOW =
  'Most new code can come later: "A browser loads the first screen alone" in packages/AGENTS.md says which, and how. If something has to be there from the start, run `node build.ts page && node test/first-load.test.ts --accept` in apps/web, which raises the limit, and say why in your commit.';
/** How much may be added before somebody has to think about it. */
const ROOM = 3_000;

const { read } = await visit('page');
const sent = (text: string) => brotliCompressSync(text).length;

async function weigh(): Promise<Load> {
  const html = await read('/');
  const addresses = linked(html);
  assert.ok(addresses.length, 'GT Page asks for no scripts');
  const scripts = await Promise.all(addresses.map(read));
  return {
    html: sent(html),
    scripts: scripts.reduce((sum, script) => sum + sent(script), 0),
    parts: await partsOfEditor(),
  };
}

/** The namespaces of our packages and the files of this app that the editor begins with, the largest first. */
async function partsOfEditor() {
  const { editor } = site.scripts;
  const { later } = site;
  const constants = await site.constants!({
    file: (address) => address,
  } as Files);
  const options = { constants, minify: false, later };
  const { scripts } = await bundle({ editor: editor! }, options);
  const named = Array.from(
    scripts.get('editor')!.parts,
    ([path, size]): [string, number] => {
      const module = /^dist\/blood\/[^/]+\/(.+)\.js$/.exec(path)?.[1];
      return [module?.replaceAll('/', '.') ?? path, size];
    }
  );
  return Object.fromEntries(named.sort(([, a], [, b]) => b - a));
}

/** What has become larger since `old`, the most first. */
function grown(now: Load, old: Load) {
  const more = (name: string, size: number, before = 0) => ({
    size: size - before,
    says: `${name}, ${before ? `${size} now` : 'new'}`,
  });
  const lines = (rows: ReturnType<typeof more>[]) =>
    rows
      .filter(({ size }) => size > 0)
      .sort((a, b) => b.size - a.size)
      .slice(0, 15)
      .map(({ size, says }) => `${`+${size}`.padStart(8)}  ${says}`);
  return [
    'Bytes with Brotli:',
    ...lines([
      more('HTML', now.html, old.html),
      more('scripts', now.scripts, old.scripts),
    ]),
    'Modules in the scripts, before names are shortened:',
    ...lines(
      Object.entries(now.parts).map(([name, size]) =>
        more(name, size, old.parts[name])
      )
    ),
  ].join('\n');
}

test('GT Page begins with no more code than before', async () => {
  const now = await weigh();
  const all = now.html + now.scripts;
  if (process.argv.includes('--accept')) {
    const limit = Math.ceil((all + ROOM) / 100) * 100;
    const record = { about: `${ABOUT} ${HOW}`, limit, ...now };
    writeFileSync(RECORD, JSON.stringify(record, undefined, 2) + '\n');
    return;
  }
  const { limit, ...old } = JSON.parse(readFileSync(RECORD, 'utf8')) as Load & {
    limit: number;
  };
  assert.ok(
    all <= limit,
    `GT Page begins with ${all} bytes, and ${limit} is the limit. What has grown since that was set:\n\n${grown(now, old)}\n\n${HOW}`
  );
});

/** Bundles what runs in a browser, and what runs on the server. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { rolldown, type OutputChunk, type Plugin } from 'rolldown';
import { minifySync } from 'rolldown/utils';
import { app } from './folders.ts';

// Browsers from the spring of 2023 on, as in the original's build.
export const BROWSERS = ['chrome111', 'edge111', 'firefox114', 'safari16.4'];

export type Bundle = {
  /** The files to serve, by address. */
  files: Map<string, string | Uint8Array>;
  /** The address of each script, and of what it loads right away. */
  scripts: Map<string, { address: string; loads: string[] }>;
};

type Options = { constants: Record<string, unknown>; minify: boolean };

const input = (constants: Options['constants'], isServer = false) => ({
  cwd: app,
  platform: isServer ? ('node' as const) : ('browser' as const),
  transform: {
    target: isServer ? 'node24' : BROWSERS,
    define: Object.fromEntries(
      Object.entries(constants).map(([name, value]) => [
        name,
        JSON.stringify(value) ?? 'undefined',
      ])
    ),
  },
});

/** Code that several scripts share gets a file of its own. */
export async function bundle(
  entries: Record<string, string>,
  { constants, minify }: Options
): Promise<Bundle> {
  const files: Bundle['files'] = new Map();
  const scripts: Bundle['scripts'] = new Map();
  if (!Object.keys(entries).length) return { files, scripts };
  const build = await rolldown({
    ...input(constants),
    input: entries,
    plugins: [workers],
  });
  const { output } = await build.generate({
    format: 'esm',
    minify,
    dir: 'assets',
    entryFileNames: 'assets/[name]-[hash].js',
    chunkFileNames: 'assets/[name]-[hash].js',
    assetFileNames: 'assets/[name]-[hash][extname]',
  });
  await build.close();
  const chunks = new Map<string, OutputChunk>();
  for (const made of output) {
    if (made.type === 'chunk') chunks.set(made.fileName, made);
    files.set(
      '/' + made.fileName,
      made.type === 'chunk' ? made.code : made.source
    );
  }
  for (const [file, chunk] of chunks) {
    if (!chunk.isEntry || !(chunk.name in entries)) continue;
    const loads = new Set<string>();
    const visit = (name: string) => {
      if (loads.has(name)) return;
      loads.add(name);
      chunks.get(name)?.imports.forEach(visit);
    };
    chunk.imports.forEach(visit);
    scripts.set(chunk.name, {
      address: '/' + file,
      loads: Array.from(loads, (name) => '/' + name),
    });
  }
  return { files, scripts };
}

/** `new URL('./worker.ts', import.meta.url)` gives the address of a script of its own. */
const workers: Plugin = {
  name: 'workers',
  transform: {
    filter: { code: 'import.meta.url' },
    handler(code, id) {
      const found = code.replace(
        /new URL\(\s*(['"])(\.{1,2}\/[^'"]+\.[cm]?[jt]s)\1,\s*import\.meta\.url\s*\)/g,
        (_, __, path: string) => {
          const chunk = this.emitFile({
            type: 'chunk',
            id: resolve(id, '..', path),
          });
          return `new URL(import.meta.ROLLUP_FILE_URL_${chunk})`;
        }
      );
      return found === code ? undefined : found;
    },
  },
};

/** The code of a script that goes into a page. What it imports later is one of the bundled scripts. */
export async function embed(
  path: string,
  entries: Record<string, string>,
  scripts: Bundle['scripts'],
  { constants, minify }: Options
) {
  const later: Plugin = {
    name: 'later',
    resolveId(asked, importer, { kind }) {
      if (kind !== 'dynamic-import') return null;
      const file = resolve(importer!, '..', asked);
      const name = Object.keys(entries).find(
        (one) => resolve(app, entries[one]!) === file
      );
      if (!name) throw new Error(`${asked} has to be one of the scripts`);
      return { id: scripts.get(name)!.address, external: 'absolute' };
    },
  };
  const build = await rolldown({
    ...input(constants),
    input: path,
    plugins: [later],
  });
  const { output } = await build.generate({ format: 'esm', minify });
  await build.close();
  return output[0].code.trim().replaceAll('</script', '<\\/script');
}

/** The code of the function that answers requests, in one file. */
export async function bundleServer(
  entry: string,
  { constants, minify }: Options
) {
  const build = await rolldown({ ...input(constants, true), input: entry });
  const { output } = await build.generate({ format: 'esm', minify });
  await build.close();
  return output[0].code;
}

/** A classic script without comments and spaces. */
export function shorten(path: string) {
  const { code, errors } = minifySync(path, readFileSync(path, 'utf8'), {
    module: false,
  });
  if (errors[0]) throw errors[0];
  return code.trim();
}

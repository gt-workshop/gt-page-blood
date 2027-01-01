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

/**
 * Bundles each script by itself, because a page needs only one of them at a
 * time, and gets it faster in one piece.
 */
export async function bundle(
  entries: Record<string, string>,
  options: Options
): Promise<Bundle> {
  const files: Bundle['files'] = new Map();
  const scripts: Bundle['scripts'] = new Map();
  await Promise.all(
    Object.entries(entries).map(async ([name, path]) => {
      const chunks = await bundleOne(name, path, options);
      for (const made of chunks)
        files.set(
          '/' + made.fileName,
          made.type === 'chunk' ? made.code : made.source
        );
      const known = new Map(
        chunks.flatMap((made) =>
          made.type === 'chunk' ? [[made.fileName, made] as const] : []
        )
      );
      const loads = new Set<string>();
      const visit = (file: string) => {
        if (loads.has(file)) return;
        loads.add(file);
        known.get(file)?.imports.forEach(visit);
      };
      const entry = chunks.find(
        (made) => made.type === 'chunk' && made.isEntry && made.name === name
      ) as OutputChunk;
      entry.imports.forEach(visit);
      scripts.set(name, {
        address: '/' + entry.fileName,
        loads: Array.from(loads, (file) => '/' + file),
      });
    })
  );
  return { files, scripts };
}

async function bundleOne(
  name: string,
  path: string,
  { constants, minify }: Options
) {
  const build = await rolldown({
    ...input(constants),
    input: { [name]: path },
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
  return output;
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

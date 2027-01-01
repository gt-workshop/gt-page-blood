/** Bundles what runs in a browser, and what runs on the server. */
import { readFileSync } from 'node:fs';
import { basename, relative, resolve } from 'node:path';
import {
  rolldown,
  type OutputAsset,
  type OutputChunk,
  type Plugin,
} from 'rolldown';
import { minifySync } from 'rolldown/utils';
import { app } from './folders.ts';

// Browsers from the spring of 2023 on, as in the original's build.
export const BROWSERS = ['chrome111', 'edge111', 'firefox114', 'safari16.4'];

export type Bundle = {
  /** The files to serve, by address. */
  files: Map<string, string | Uint8Array>;
  scripts: Map<string, Script>;
};

export type Script = {
  address: string;
  /** The addresses of what it loads right away. */
  loads: string[];
  /** The modules in all of those, and how many bytes of each are left there before names are shortened. */
  parts: Map<string, number>;
};

type Options = {
  constants: Record<string, unknown>;
  minify: boolean;
  /** See `later` of a site. */
  later?: Record<string, string>;
};
type Made = OutputChunk | OutputAsset;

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
      const parts = new Map<string, number>();
      for (const file of [entry.fileName, ...loads])
        for (const [id, part] of Object.entries(known.get(file)?.modules ?? {}))
          if (part.renderedLength)
            parts.set(relative(app, id), part.renderedLength);
      scripts.set(name, {
        address: '/' + entry.fileName,
        loads: Array.from(loads, (file) => '/' + file),
        parts,
      });
    })
  );
  return { files, scripts };
}

/**
 * Lets Chrome compile a whole script while it arrives. Otherwise it compiles
 * each function when it is called first, which is when somebody waits for it.
 * https://v8.dev/blog/explicit-compile-hints
 */
const COMPILE_ALL = '//# allFunctionsCalledOnLoad';

/** `inside` are the workers that are being bundled at this moment, the innermost last. */
async function bundleOne(
  name: string,
  path: string,
  options: Options,
  inside: string[] = []
): Promise<Made[]> {
  const { constants, minify, later = {} } = options;
  const beside: Made[] = [];
  const build = await rolldown({
    ...input(constants),
    input: { [name]: path },
    preserveEntrySignatures: 'allow-extension',
    plugins: [workers(options, beside, inside)],
  });
  const { output } = await build.generate({
    format: 'esm',
    minify,
    dir: 'assets',
    codeSplitting: {
      groups: [
        // What a page needs at first is in no other file.
        { name, tags: ['$initial'], priority: 1 },
        ...Object.entries(later).map(([name, path]) => ({
          name,
          test: (id: string) => id.endsWith(`/${path}`),
        })),
      ],
    },
    entryFileNames: 'assets/[name]-[hash].js',
    chunkFileNames: 'assets/[name]-[hash].js',
    postBanner: (made) =>
      made.name === name && !inside.length ? COMPILE_ALL : '',
    assetFileNames: 'assets/[name]-[hash][extname]',
  });
  await build.close();
  return [...output, ...beside];
}

/** Stands before the path of a worker until it is known whether anything starts it. */
const WORKER = 'worker:';

/**
 * `new URL('./worker.ts', import.meta.url)` gives the address of a script of
 * its own. It shares no files with the page, so that neither of them loads what
 * only the other needs, and the worker comes in one piece. What is made for it
 * goes to `beside`.
 *
 * A module can hold both what runs in a worker and what starts it. So a worker
 * is only made for code that is still there once unused code is gone.
 */
const workers = (
  options: Options,
  beside: Made[],
  inside: string[]
): Plugin => ({
  name: 'workers',
  transform: {
    filter: { code: 'import.meta.url' },
    handler(code, id) {
      const text = code.replace(
        /new URL\(\s*(['"])(\.{1,2}\/[^'"]+\.[cm]?[jt]s)\1,\s*import\.meta\.url\s*\)/g,
        (_whole, _quote, path: string) => {
          const named = JSON.stringify(WORKER + resolve(id, '..', path));
          return `new URL(${named}, import.meta.url)`;
        }
      );
      return text === code ? undefined : text;
    },
  },
  async renderChunk(code) {
    let text = code;
    for (const [whole, , path] of code.matchAll(
      new RegExp(`(["'\`])${WORKER}([^"'\`]+)\\1`, 'g')
    )) {
      // One that starts another of its kind knows its own address.
      if (path === inside.at(-1)) {
        text = text.replace(whole, 'location.href');
        continue;
      }
      if (inside.includes(path!))
        throw new Error(`Workers start each other: ${inside.join(', ')}`);
      const name = basename(path!).replace(/\.[cm]?[jt]s$/, '');
      const made = await bundleOne(name, path!, options, [...inside, path!]);
      beside.push(...made);
      const { fileName } = made.find(
        (one) => one.type === 'chunk' && one.isEntry
      )!;
      text = text.replace(whole, JSON.stringify(`./${basename(fileName)}`));
    }
    return text === code ? undefined : text;
  },
});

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

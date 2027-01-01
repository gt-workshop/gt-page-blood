// Bundles built modules as a page would be, with each bundler that the workspace has.
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const page = createRequire(
  new URL('../../../apps/page/package.json', import.meta.url)
);
const load = (name) => import(pathToFileURL(page.resolve(name)).href);
const vite = await load('vite');
const esbuild = await load('esbuild');
const { rolldown } = await import(
  pathToFileURL(createRequire(page.resolve('vite')).resolve('rolldown')).href
);

/**
 * The files of each bundler by name, with the imports between them. Vite finds the files that workers start from, and
 * the others get them as further entries, beside the page's.
 */
const bundlers = {
  async rolldown(input, out, workers) {
    const bundle = await rolldown({
      input: Object.fromEntries(
        [input, ...workers].map((file) => [basename(file, '.js'), file])
      ),
      platform: 'browser',
      logLevel: 'silent',
    });
    const { output } = await bundle.write({ dir: out, format: 'esm' });
    return output;
  },
  async vite(input, out) {
    const { output } = await vite.build({
      root: dirname(input),
      configFile: false,
      logLevel: 'silent',
      base: './',
      worker: { format: 'es' },
      build: {
        outDir: out,
        emptyOutDir: false,
        minify: false,
        rollupOptions: { input },
      },
    });
    return output;
  },
  async esbuild(input, out, workers) {
    const { metafile, outputFiles } = await esbuild.build({
      entryPoints: [input, ...workers],
      entryNames: '[name]',
      outdir: out,
      bundle: true,
      splitting: true,
      format: 'esm',
      platform: 'browser',
      metafile: true,
      write: false,
      absWorkingDir: dirname(input),
    });
    for (const file of outputFiles) {
      mkdirSync(dirname(file.path), { recursive: true });
      writeFileSync(file.path, file.contents);
    }
    return Object.entries(metafile.outputs).map(([path, made]) => ({
      type: 'chunk',
      fileName: path.split('/').at(-1),
      isEntry: made.entryPoint !== undefined && !path.includes('chunk'),
      imports: made.imports
        .filter((one) => one.kind === 'import-statement')
        .map((one) => one.path.split('/').at(-1)),
      code: outputFiles.find((file) =>
        file.path.endsWith(path.split('/').at(-1))
      ).text,
    }));
  },
};

/**
 * What each bundler makes of `code`, a module in `folder`: the code a page gets at once, the code it can get later, and
 * the file to start with.
 */
export async function bundled(folder, code) {
  const input = join(folder, 'start.js');
  writeFileSync(input, code);
  // The same worker can have a file beside each module that starts it.
  const workers = new Map(
    readdirSync(folder, { recursive: true })
      .filter((file) => file.endsWith('.worker.js'))
      .map((file) => [basename(file), join(folder, file)])
  );
  const made = [];
  for (const [name, run] of Object.entries(bundlers)) {
    const out = join(folder, `with-${name}`);
    const files = (await run(input, out, [...workers.values()]))
      .filter((file) => file.fileName.endsWith('.js'))
      // Vite gives the bundle of a worker as a file it knows nothing about.
      .map((file) => ({ imports: [], code: String(file.source), ...file }));
    const at = new Map(files.map((file) => [file.fileName, file]));
    const entry = files.find(
      (file) => file.isEntry && /^(assets\/)?start/.test(file.fileName)
    );
    const first = new Set([entry]);
    for (const file of first)
      for (const next of file.imports)
        if (at.has(next)) first.add(at.get(next));
    const text = (some) => some.map((file) => file.code).join('\n');
    made.push({
      name,
      first: text([...first]),
      later: text(files.filter((file) => !first.has(file))),
      start: join(out, entry.fileName),
    });
  }
  return made;
}

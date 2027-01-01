/** How scripts and workers become files. */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { bundle } from '../build/scripts.ts';

const folder = mkdtempSync(join(tmpdir(), 'scripts-'));
after(() => rmSync(folder, { recursive: true }));

/** Bundles some modules, of which `page.ts` is the page. Gives its code and the names of all files. */
async function made(
  modules: Record<string, string>,
  later?: Record<string, string>
) {
  for (const [name, code] of Object.entries(modules))
    writeFileSync(join(folder, name), code);
  const { files, scripts } = await bundle(
    { page: join(folder, 'page.ts') },
    { constants: {}, minify: true, later }
  );
  const names = Array.from(files.keys(), (name) =>
    name.replace(/^\/assets\/|-[\w-]{8}(?=\.js$)/g, '')
  ).sort();
  return { page: String(files.get(scripts.get('page')!.address)), names };
}

const START = `new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })`;

test('a worker can come from the module that starts it', async () => {
  const both = `
    export const start = () => ${START};
    export const serve = () => postMessage('ready');`;
  const { page, names } = await made({
    'both.ts': both,
    'page.ts': `import { start } from './both.ts'; start();`,
    'worker.ts': `import { serve } from './both.ts'; serve();`,
  });
  assert.deepEqual(names, ['page.js', 'worker.js']);
  assert.match(page, /\.\/worker-[\w-]{8}\.js/);
});

test('a worker that nothing starts is no file', async () => {
  const { names } = await made({
    'both.ts': `export const start = () => ${START}; export const other = 1;`,
    'page.ts': `import { other } from './both.ts'; console.log(other);`,
    'worker.ts': `postMessage('ready');`,
  });
  assert.deepEqual(names, ['page.js']);
});

test('a worker that starts more of its kind knows where it is', async () => {
  const { names } = await made({
    'page.ts': `${START};`,
    'worker.ts': `if (self.name !== 'inner') ${START};`,
  });
  assert.deepEqual(names, ['page.js', 'worker.js']);
});

test('what loads later is one file, without anything that is there already', async () => {
  const modules = {
    'page.ts': `
      import { first } from './first.ts';
      export const open = () => [first, import('./rest.ts'), import('./other.ts')];`,
    'rest.ts': `
      import { first } from './first.ts';
      import { both } from './both.ts';
      console.log('rest', first, both);`,
    'other.ts': `import { both } from './both.ts'; console.log('other', both);`,
    'first.ts': `export const first = ['first'];`,
    'both.ts': `export const both = ['both'];`,
  };
  const apart = await made(modules);
  assert.deepEqual(apart.names, ['both.js', 'other.js', 'page.js', 'rest.js']);
  const { page, names } = await made(modules, { rest: 'rest.ts' });
  assert.deepEqual(names, ['other.js', 'page.js', 'rest.js']);
  assert.match(page, /^\/\/# allFunctionsCalledOnLoad\n.*first/s);
  assert.doesNotMatch(page, /both/);
});

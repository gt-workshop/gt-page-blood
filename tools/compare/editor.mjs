// Editors as somebody had them made with an older GT Page, put together by the original's own compiler: see
// apps/page/src/remix.
import { execFile } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { compile } from '../../apps/page/src/remix/compiler.ts';

const app = new URL('../../apps/page/', import.meta.url);

/** The editor of GT Page, which people could change. */
function sources() {
  const read = (folder, kinds) => {
    const at = new URL(`src/${folder}/`, app);
    return readdirSync(at)
      .filter((name) => kinds.test(name))
      .map((name) => [
        folder === 'editor' ? name : `${folder}/${name}`,
        readFileSync(new URL(name, at), 'utf8'),
      ]);
  };
  return Object.fromEntries([
    ...read('editor', /\.(?:tsx?|css)$/),
    ...read('grading', /\.ts$/),
  ]);
}

/** What the editor is made with, which a build of the original puts there. */
async function libraries() {
  const file = new URL('public/vendor.js', app);
  if (!existsSync(file))
    await promisify(execFile)(process.execPath, ['scripts/vendor.mjs'], {
      cwd: fileURLToPath(app),
    });
  return readFileSync(file, 'utf8');
}
let made;
/** The compiler asks the page for them. Only one scene at a time waits for that. */
async function make(files) {
  made ??= libraries();
  const text = await made;
  const { fetch } = globalThis;
  globalThis.fetch = async () => new Response(text);
  // The compiler asks before it gives an answer.
  const done = compile(files);
  globalThis.fetch = fetch;
  return done;
}

const kept = new Map();
/**
 * An editor as the browser keeps it. Without `files` it is the one of GT Page, and otherwise `{ 'Page.tsx': … }`. `more`
 * is what else it says about itself, such as another `documentVersion`.
 */
export async function savedEditor(files, more) {
  const key = JSON.stringify(files ?? '');
  if (!kept.has(key)) kept.set(key, make(files ?? sources()));
  const { js, css } = await kept.get(key);
  return JSON.stringify({
    id: 'their-editor',
    sources: { 'Page.tsx': files?.['Page.tsx'] ?? '' },
    js,
    css,
    documentVersion: 4,
    ...more,
  });
}

// The package built from Blood: fast, and checked, which runs what native code runs.
import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const root = fileURLToPath(new URL('../../..', import.meta.url));

async function build(...flags) {
  const dir = mkdtempSync(join(tmpdir(), 'script-'));
  after(() => rmSync(dir, { recursive: true }));
  await run(
    join(root, 'tools/bloodjs/bloodjs'),
    ['build', 'script', '--emit', 'js', ...flags, '-o', dir],
    { cwd: root }
  );
  const load = (name) => import(pathToFileURL(join(dir, name)).href);
  const names = 'syntax pattern number big types machine rule'.split(' ');
  const [script, ...parts] = await Promise.all([
    load('script.js'),
    ...names.map((name) => load(`script/${name}.js`)),
  ]);
  return {
    script,
    ...Object.fromEntries(names.map((name, i) => [name, parts[i]])),
  };
}
const [fast, checked] = await Promise.all([build('--fast'), build()]);
export const builds = { fast, checked };

/** `check` with a plain answer, and whether the text is blank. Where MDX wants a spread, it asks for that before it checks. */
export function check({ script }, source, goal, names = []) {
  const isBlank = goal !== 'Module' && script.isBlank(source);
  if (isBlank && goal === 'Spread') return { isBlank };
  let found;
  try {
    found = script.check(
      source,
      goal === 'Module' ? { $: 'Module', names } : goal
    );
  } catch (error) {
    if (error.type !== 'script.SyntaxError') throw error;
    return { ...error.value };
  }
  if (isBlank) return { isBlank };
  if (goal === 'Expression') return { value: found.value?._0 };
  return goal === 'Spread' ? {} : { imports: found.imports };
}

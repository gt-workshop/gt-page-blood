// Who follows a guide gets the versions that we use. Each newer Blood refuses to work with the one that workspace.blood names.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const find = (path, pattern) => read(path).match(pattern)?.[1];

const blood = find('workspace.blood', /toolchain: "(.+)"/);
const node = read('.nvmrc').trim();
/** All that Vercel lets us choose. */
const major = node.split('.')[0];
const pnpm = find('package.json', /"packageManager": "pnpm@([\d.]+)/);
const installs = /install\.sh \| sh -s -- --version ([\d.]+)/;
for (const [what, path, pattern, version] of [
  ['Blood', 'README.md', installs, blood],
  ['Blood', 'AGENTS.md', installs, blood],
  ['Blood', 'packages/BLOOD.md', /know about Blood ([\d.]+) to/, blood],
  ['Blood', 'apps/web/vercel.json', installs, blood],
  ['Blood', '.github/actions/blood/action.yml', /[0-9a-f]{40} # v(.+)/, blood],
  ['Node.js', 'README.md', /Node\.js ([\d.]+\d)/, node],
  ['Node.js', 'apps/web/package.json', /"node": "(\d+)\.x"/, major],
  ['Node.js', 'apps/web/build/output.ts', /'nodejs(\d+)\.x'/, major],
  ['pnpm', 'README.md', /pnpm ([\d.]+\d)/, pnpm],
  ['pnpm', 'apps/web/vercel.json', /pnpm@([\d.]+)/, pnpm],
])
  test(`${path} names the ${what} that we use`, () =>
    assert.equal(find(path, pattern), version));

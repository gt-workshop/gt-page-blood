// What a library is built from.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { build } from './build.mjs';

test('a library has the packages below it that it depends on, and not the others', async () => {
  const { fast, folder } = await build('pub fn one() -> u8 { 1 }', [], {
    onlyFast: true,
    more: { 'demo.same': 'pub fn two() -> u8 { 2 }' },
    packages: {
      'demo.parts': { code: 'pub fn three() -> u8 { 3 }', isUsed: true },
      'demo.parts.native': { code: 'pub fn four() -> u8 { 4 }' },
      // Such a package often has a program that can only be native.
      'demo.native': { code: 'pub fn main() -> u8 { 5 }' },
    },
  });
  const load = (name) => import(pathToFileURL(join(folder, name)).href);
  assert.equal(fast.one(), 1);
  assert.equal((await load('demo/same.js')).two(), 2);
  assert.equal((await load('demo/parts.js')).three(), 3);
  for (const name of ['demo/native.js', 'demo/parts/native.js'])
    assert(!existsSync(join(folder, name)), name);
});

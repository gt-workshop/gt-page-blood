// Compares the names of characters with the lists of the original, in both kinds of JavaScript build.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from '../../../tools/bloodjs/test/build.mjs';
import {
  characterEntities,
  characterEntitiesLegacy,
} from '../scripts/original.mjs';

const { fast, checked } = await build(
  `
pub fn find(name: str) -> Option<str> { chars.names.find(name) }
pub fn find_old(name: str) -> Option<str> { chars.names.find_old(name) }
`,
  ['chars']
);
const names = Object.keys(characterEntities);
const old = new Set(characterEntitiesLegacy);

for (const [kind, { find, findOld }] of Object.entries({ fast, checked })) {
  test(`${kind}: what all names stand for`, () => {
    for (const name of names) {
      assert.equal(find(name), characterEntities[name], name);
      assert.equal(
        findOld(name),
        old.has(name) ? characterEntities[name] : undefined,
        name
      );
    }
  });

  test(`${kind}: what is almost a name`, () => {
    const almost = names.flatMap((name) => [
      name.slice(0, -1),
      name.slice(1),
      `${name}x`,
      `${name}1`,
      name.toUpperCase(),
      ` ${name}`,
    ]);
    for (const name of almost)
      assert.equal(
        find(name),
        Object.hasOwn(characterEntities, name)
          ? characterEntities[name]
          : undefined,
        name
      );
  });
}

// Puts made-up results of two parts together.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { png } from '../documents.mjs';

const program = fileURLToPath(new URL('../together.mjs', import.meta.url));
const folder = mkdtempSync(join(tmpdir(), 'compare-together-'));
after(() => rmSync(folder, { recursive: true }));

const SAME = {
  scenes: 20,
  same: 20,
  different: 0,
  failed: 0,
  captures: 40,
  seconds: 90,
  meant: [],
  found: [],
};
const DIFFERENT = {
  ...SAME,
  same: 17,
  different: 1,
  seconds: 150,
  meant: [['missing parts: The new version has them.', 2]],
  found: [
    {
      scene: 'toolbar › a <b> in a name',
      moment: 'at rest',
      said: ['picture       4 pixels differ', 'page          a | b'],
      pictures: { original: 'toolbar/1.original.png' },
    },
  ],
};

/** Puts the results of some parts together, by their numbers. Gives how it ended, the table and the page. */
function together(name, parts) {
  const results = join(folder, name);
  for (const [part, result] of Object.entries(parts)) {
    const own = join(results, `part-${part}`);
    mkdirSync(join(own, 'toolbar'), { recursive: true });
    writeFileSync(join(own, 'toolbar/1.original.png'), png(4, 4));
    writeFileSync(
      join(own, 'results.json'),
      JSON.stringify({ ...result, part: `${part}/2` })
    );
  }
  const page = join(folder, `${name}.html`);
  const { status, stdout } = spawnSync(process.execPath, [
    program,
    results,
    page,
  ]);
  return { status, table: String(stdout), page: readFileSync(page, 'utf8') };
}

test('what differs in two parts is in one table and one page', () => {
  const { status, table, page } = together('both', { 1: SAME, 2: DIFFERENT });
  assert.equal(status, 1);
  assert.match(table, /^# 37 of 40 scenes are the same$/m);
  assert.match(
    table,
    /^1 differ, 2 differ on purpose, 80 captures .* 2\.5 minutes\.$/m
  );
  assert.match(
    table,
    /^\| toolbar › a &lt;b> in a name › at rest \| picture {7}4 pixels differ<br>page {10}a &#124; b \|$/m
  );
  assert.match(table, /^- 2 in missing parts: The new version has them\.$/m);
  assert.match(page, /<h2>toolbar › a &lt;b> in a name › at rest<\/h2>/);
  assert.match(page, /<img alt="" src="data:image\/png;base64,iVBOR/);
});

test('it ends well if nothing differs', () => {
  const { status, table } = together('same', { 1: SAME, 2: SAME });
  assert.equal(status, 0);
  assert.match(table, /^# 40 of 40 scenes are the same$/m);
});

test('a part without results is a mistake', () => {
  const { status, table } = together('one', { 2: SAME });
  assert.equal(status, 1);
  assert.match(table, /Part 1\/2 has no results/);
});

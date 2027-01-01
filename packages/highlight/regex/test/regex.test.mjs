// Compares the engine with Oniguruma: some patterns of a grammar at a time, in random lines made of their own words, and
// random patterns.
// `SEED=1` repeats a run, and `TIMES=10` makes a longer one.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { files } from '../../scripts/grammars.mjs';
import { find } from '../../scripts/shiki.mjs';
import { Chance, seed } from '../../test/chance.mjs';
import { line } from '../../test/texts.mjs';
import * as random from './patterns.mjs';

console.log(`SEED=${seed}`);
const rounds = 4000 * Number(process.env.TIMES ?? 1);

const folder = mkdtempSync(join(tmpdir(), 'regex-'));
after(() => rmSync(folder, { recursive: true }));
const root = fileURLToPath(new URL('../../../..', import.meta.url));
execFileSync(
  join(root, 'tools/bloodjs/bloodjs'),
  ['build', 'highlight.regex', '--emit', 'js', '--fast', '-o', folder],
  { cwd: root }
);
const open = (file) =>
  import(pathToFileURL(join(folder, 'highlight', file)).href);
const normal = await open('regex.js');
// The same engine, but it remembers from the first step on what it has tried, and not only once a search takes long.
const code = readFileSync(join(folder, 'highlight/regex.js'), 'utf8');
assert.match(code, /const EAGER = 4000;/);
writeFileSync(
  join(folder, 'highlight/careful.js'),
  code.replace('const EAGER = 4000;', 'const EAGER = 0;')
);
const careful = await open('careful.js');

const { createOnigurumaEngine } = await import(
  pathToFileURL(find('shiki/engine/oniguruma')).href
);
const wasm = readFileSync(find('shiki/onig.wasm'));
const oniguruma = await createOnigurumaEngine(
  async () =>
    new Response(wasm, { headers: { 'Content-Type': 'application/wasm' } })
);

/** `\A` and `\G` match nowhere if they aren't allowed to, as in vscode-textmate. */
const without = (source, anchors) =>
  source.replace(/\\[^]/g, (pair) =>
    anchors.includes(pair) ? '\uffff' : pair
  );

/** Oniguruma's function for some patterns, or nothing if it can't read one of them. */
function theirs(patterns) {
  const open = (sources) => {
    const scanner = oniguruma.createScanner(sources);
    after.push(() => scanner.dispose?.());
    return scanner;
  };
  const after = [];
  try {
    // Shiki puts something in the place of a bad pattern that matches anything.
    for (const source of patterns)
      if (open([`(?!)(?:${source})`]).findNextMatchSync('\u0001\n', 0, 0))
        return undefined;
    const scanner = open(patterns);
    after.pop();
    return {
      find(text, from) {
        const match = scanner.findNextMatchSync(text, from, 0);
        return match
          ? [
              match.index,
              ...match.captureIndices.map(({ start, end }) =>
                // A group that matched nothing is all the same as one that isn't there.
                start === end ? '-' : `${start}-${end}`
              ),
            ]
          : [];
      },
      dispose: () => scanner.dispose?.(),
    };
  } catch {
    return undefined;
  } finally {
    for (const dispose of after) dispose();
  }
}

const engines = new Map(
  [normal, careful].map((lib) => [lib, [lib.Engine_new(), lib.Lines_new()]])
);
const every = Array.from({ length: 1000 }, (_, i) => i);
/** The package's function for some patterns. */
function ours(lib, patterns, first, searched) {
  const [engine, lines] = engines.get(lib);
  const scanner = lib.Engine_scanner(
    engine,
    patterns.map((source) => lib.Engine_pattern(engine, source, every))
  );
  return (text, from) => {
    lib.Lines_clear(lines);
    const start = lib.Lines_add(lines, text, 0, text.length - 1);
    const at = start + Array.from(text.slice(0, from)).length;
    const index = lib.Engine_find(engine, scanner, lines, {
      line: start,
      from: at,
      to: lib.NONE,
      long: Buffer.byteLength(text) >= 1000,
      first: first ? start : 0,
      searchedFrom: searched ? at : 0,
    });
    if (index === lib.NONE) return [];
    const units = [0];
    for (const c of text) units.push(units.at(-1) + c.length);
    const groups = [];
    for (let i = 0; i < engine.count; i += 2) {
      const [a, b] = engine.places.slice(i, i + 2);
      const isThere = a !== b && a !== lib.NONE && b !== lib.NONE;
      groups.push(isThere ? `${units[a - start]}-${units[b - start]}` : '-');
    }
    return [index, ...groups];
  };
}

test('patterns find what they find in Oniguruma', (t) => {
  const c = new Chance(seed);
  const grammars = Array.from(
    files().values(),
    (file) => JSON.parse(file).patterns
  ).filter((patterns) => patterns.length);
  let [searches, matches, bad] = [0, 0, 0];
  for (let i = 0; i < rounds; i++) {
    const all = c.pick(grammars);
    const patterns = c.some(c.once(2) ? 1 : 5, () => c.pick(all));
    const [first, searched] = [!c.once(4), !c.once(4)];
    const anchors = [first ? '' : '\\A', searched ? '' : '\\G'];
    const real = theirs(patterns.map((source) => without(source, anchors)));
    if (!real) {
      bad++;
      continue;
    }
    const own = ours(normal, patterns, first, searched);
    for (let k = 0; k < 6; k++) {
      let text = `${line(c, patterns)}\n`;
      if (c.once(20)) text = `${'x '.repeat(450)}${text}`;
      // Not in the middle of a character of two units.
      const chars = Array.from(text);
      const from = chars
        .slice(0, k ? c.below(chars.length) : 0)
        .join('').length;
      const began = performance.now();
      const expected = real.find(text, from);
      const gaveUp = !expected.length && performance.now() - began > 60;
      const found = own(text, from);
      searches++;
      if (expected.length) matches++;
      if (gaveUp && found.length) {
        t.diagnostic(`Oniguruma gave up: ${patterns} in ${text}`);
        continue;
      }
      assert.deepEqual(
        found,
        expected,
        JSON.stringify({ patterns, text, from })
      );
    }
    real.dispose();
  }
  t.diagnostic(
    `${searches} searches, ${matches} matches, ${bad} rounds with a bad pattern`
  );
});

/**
 * Whether only the calls of a pattern keep Oniguruma from finding this. It gives a loop no way back if what follows can't be in
 * it, and forgets that the loop can be a group that is called elsewhere too: `\g<1>([ab]+)c` never matches there. Then it has
 * to find the same place once the calls are written out.
 */
function isLostInCalls(source, text, found) {
  const written = random.withoutCalls(source);
  const real = written && written !== source && theirs([written]);
  if (!real) return false;
  const place = (groups) => groups.slice(0, 2);
  const isSame = isDeepStrictEqual(place(real.find(text, 0)), place(found));
  real.dispose();
  return isSame;
}

test('random patterns do too, also when a search is careful from the start', (t) => {
  const c = new Chance(seed, 1);
  let [searches, matches, lost] = [0, 0, 0];
  for (let i = 0; i < rounds / 2; i++) {
    const patterns = [random.pattern(c)];
    const real = theirs(patterns);
    if (!real) continue;
    const both = [normal, careful].map((lib) =>
      ours(lib, patterns, true, true)
    );
    for (let k = 0; k < 4; k++) {
      const text = random.text(c);
      const began = performance.now();
      const expected = real.find(text, 0);
      if (!expected.length && performance.now() - began > 60) continue;
      searches++;
      if (expected.length) matches++;
      for (const own of both) {
        const found = own(text, 0);
        const isSame = isDeepStrictEqual(found, expected);
        if (!isSame && isLostInCalls(patterns[0], text, found)) lost++;
        else
          assert.deepEqual(found, expected, JSON.stringify({ patterns, text }));
      }
    }
    real.dispose();
  }
  t.diagnostic(
    `${searches} searches, ${matches} matches, ${lost} of ours only without calls`
  );
});

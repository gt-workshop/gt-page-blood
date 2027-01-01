// A worker that compares the package with the original. Each round has highlighters of its own. All highlighters of Shiki
// in one worker share the memory of Oniguruma, which is full after about 20 of them, so a worker does only a few rounds.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parentPort, workerData } from 'node:worker_threads';
import { differ, original, ours, smallest } from './both.mjs';
import { Chance } from './chance.mjs';
import { code, cut, read, samples } from './texts.mjs';

// Shiki tells about patterns that it can't read.
console.warn = () => {};

const { folder, names, seed, rounds, calls } = workerData;
const build = { fast: await ours(folder, 'fast') };
build.checked = await ours(folder, 'checked');
const all = [...samples.values()];

const patterns = new Map();
/** The patterns of a language's grammar. Some have none, and only include others. */
function patternsOf(lang) {
  if (!patterns.has(lang)) {
    const file = join(folder, 'grammars', `${lang}.json`);
    const own = JSON.parse(readFileSync(file, 'utf8')).patterns;
    patterns.set(lang, own.length ? own : ['<div>', '{%', 'foo \\w+']);
  }
  return patterns.get(lang);
}

/** Names that aren't languages, or are parts of others. */
const ODD =
  'unknown constructor __proto__ ../js toString TypeScript text ansi markdown-vue jinja-html cpp-macro es-tag-css'.split(
    ' '
  );

function block(c, langs) {
  const lang = c.pick(langs);
  const text = code(c, samples.get(lang), patternsOf(lang), all);
  if (c.once(6)) {
    const around = c.pick(['markdown', 'mdx', 'vue', 'html', 'asciidoc']);
    const open = `<script lang="${lang}">`;
    return {
      lang: around,
      text: c.once(3)
        ? `${open}\n${text}\n</script>`
        : `\`\`\`${c.pick(names.get(lang))}\n${text}\n\`\`\`\n`,
    };
  }
  return { lang: c.once(30) ? c.pick(ODD) : c.pick(names.get(lang)), text };
}
/** More colors than all blocks may have together, or nearly. */
const dense = (c) =>
  c.some(20, () => ({
    lang: c.pick(['json', 'js', 'http']),
    text: 'GET "a" 1\n'.repeat(c.below(c.once(5) ? 1000 : 250)),
  }));

const result = { blocks: 0, ranges: 0, full: 0, silent: [], wrong: [] };

/** Compares two functions for some blocks. It says whether they agree, and adds what is wrong to the result. */
async function compare(mine, theirs, blocks, loaded) {
  const a = mine(blocks);
  const b = await theirs(blocks);
  result.blocks += blocks.length;
  result.ranges += b.flat().length;
  if (b.length < blocks.length) result.full++;
  const i = blocks.findIndex((_, i) => differ(a[i] ?? [], b[i] ?? []) >= 0);
  if (i < 0 && a.length === b.length) return true;

  const { lang } = blocks[Math.max(i, 0)];
  const both = async (text) => {
    const [x] = mine([{ lang, text }]);
    const [y] = await theirs([{ lang, text }]);
    const at = differ(x, y);
    return at < 0 ? undefined : { ours: x[at], theirs: y[at] };
  };
  const text = await smallest(blocks[Math.max(i, 0)].text, both);
  const began = performance.now();
  const found = await both(text);
  // Oniguruma gives up after ten million steps back, which takes a while, and the rest of the line has no colors then.
  const gaveUp = found && !found.theirs && performance.now() - began > 60;
  result.wrong.push({ lang, text, gaveUp, ...found, loaded });
  return gaveUp;
}

for (const { number, langs, files } of rounds) {
  const c = new Chance(seed, number);
  const [mine, checked, theirs] = [build.fast(), build.checked(), original()];
  const loaded = [];
  let isRight = true;
  for (const [lang, file] of files) {
    const text = read(file);
    loaded.push(file);
    for (const part of [text.slice(0, 20_000), cut(c, text, 5000)])
      isRight &&= await compare(mine, theirs, [{ lang, text: part }], loaded);
  }
  for (const lang of langs) {
    const blocks = [{ lang, text: samples.get(lang) }];
    loaded.push(lang);
    const { ranges } = result;
    isRight &&= await compare(mine, theirs, blocks, loaded);
    isRight &&= await compare(checked, theirs, blocks, loaded);
    if (ranges === result.ranges) result.silent.push(lang);
  }
  for (let i = 0; isRight && i < calls * langs.length; i++) {
    const blocks = c.once(25) ? dense(c) : c.some(4, () => block(c, langs));
    loaded.push(blocks.map(({ lang }) => lang).join('+'));
    isRight = await compare(mine, theirs, blocks, loaded);
  }
}
parentPort.postMessage(result);

// Colors code with the package and with the original, and finds where the two differ.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createSyntaxHighlighter } from '../../../apps/page/src/workspace/syntax.ts';

const require = createRequire(
  new URL('../../../apps/page/package.json', import.meta.url)
);
const wasm = readFileSync(require.resolve('shiki/onig.wasm'));

/** The original's function. */
export function original() {
  const highlight = createSyntaxHighlighter(
    async () =>
      new Response(wasm, { headers: { 'Content-Type': 'application/wasm' } })
  );
  return async (blocks) => {
    // Shiki leaves the rest of a line as it is after half a second. In a test that depends on what else the computer
    // does, so its clock stands still.
    const { now } = Date;
    Date.now = () => 0;
    try {
      return await highlight(blocks);
    } finally {
      Date.now = now;
    }
  };
}

/** The package from the build in `folder/build`, with the grammars in `folder/grammars`. */
export async function ours(folder, build) {
  const file = pathToFileURL(join(folder, build, 'highlight.js')).href;
  const { css, ...lib } = await import(file);
  return () => {
    const highlighter = lib.Highlighter_new();
    return (blocks) => {
      for (const name of lib.Highlighter_missing(highlighter, blocks)) {
        const text = readFileSync(join(folder, 'grammars', `${name}.json`));
        lib.Highlighter_add(highlighter, name, text.toString());
      }
      const all = lib.Highlighter_colors(highlighter, blocks);
      return Array.from(all, (ranges, i) => {
        // Only fast builds count in UTF-16 units.
        const unit = build === 'fast' ? Number : unitsOf(blocks[i].text);
        return Array.from(ranges, ({ from, to, color }) => ({
          from: unit(from),
          to: unit(to),
          color: css(color),
        }));
      });
    };
  };
}

/** Turns places in UTF-8 bytes into places in UTF-16 units. */
function unitsOf(text) {
  const bytes = Buffer.from(text);
  return (at) => bytes.toString('utf8', 0, Number(at)).length;
}

/** The first range that isn't the same in two lists, or -1. */
export function differ(a, b) {
  const same = (x, y) =>
    x?.from === y?.from && x?.to === y?.to && x?.color === y?.color;
  for (let i = 0; i < Math.max(a.length, b.length); i++)
    if (!same(a[i], b[i])) return i;
  return -1;
}

/** A part of a text, as small as it gets in a few seconds, for which `isWrong` still holds. */
export async function smallest(text, isWrong) {
  const end = performance.now() + 5000;
  for (let size = text.length; size > 0; size = Math.floor(size / 2)) {
    for (let at = 0; at < text.length && performance.now() < end; ) {
      const less = text.slice(0, at) + text.slice(at + size);
      if (await isWrong(less)) text = less;
      else at += size;
    }
  }
  return text;
}

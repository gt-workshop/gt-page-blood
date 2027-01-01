// The words in our dictionaries, so that random texts can have real ones.
import { readFileSync } from 'node:fs';

const SHAPE =
  /size: (\d+)\s+bits: (\d+)\s+letters: r#"(.*?)"#\s+nodes: r#"(.*?)"#/s;

/** All words of a language, such as `thai`. `tree.blood` says how they are written. */
export function wordsOf(language) {
  const file = new URL(`../dictionaries/${language}.blood`, import.meta.url);
  const [, size, bits, ...texts] = SHAPE.exec(readFileSync(file, 'utf8'));
  const [letters, nodes] = texts.map((text) => text.split('\n'));
  /** The numbers in a row, which take so many symbols each. */
  const numbers = (row, count) =>
    Array.from({ length: row.length / count }, (_, i) =>
      [...row.slice(i * count, (i + 1) * count)].reduce(
        (n, symbol) => n * 64 + symbol.charCodeAt(0) - 48,
        0
      )
    );
  const words = [];
  const add = (word, cost) => cost && words.push(word);
  const all = letters.flatMap((row) => numbers(row, 4));
  const characters = all
    .filter((_, i) => i % 2 === 0)
    .map((n) => String.fromCodePoint(n >> 8));
  /** What comes before the letter of each node. */
  const starts = [];
  for (let i = 0; i < characters.length - 1; i++) {
    add(characters[i], all[i * 2] & 255);
    for (let n = all[i * 2 + 1]; n < all[i * 2 + 3]; n++)
      starts[n] = characters[i];
  }
  // The children of the first node that has any come first, and so on.
  let child = starts.length;
  const packed = nodes.flatMap((row) => numbers(row.slice(4), Number(size)));
  const isLast = (n) => packed[n] & 1;
  for (const [n, node] of packed.entries()) {
    const [rest, shape] = [Math.floor(node / 4), node & 3];
    const word = starts[n] + characters[Math.floor(rest / 2 ** bits)];
    add(word, rest % 2 ** bits);
    if (!(shape & 2)) continue;
    do starts[child] = word;
    while (!isLast(child++));
  }
  return words;
}

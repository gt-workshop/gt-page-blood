// Random patterns over a few letters. They combine what grammars use in ways that no grammar does.

const taking = [
  'a',
  'b',
  'c',
  'a',
  'b',
  'ab',
  'aa',
  '.',
  '[ab]',
  '[^a]',
  '\\w',
];
const tests = [
  '^',
  '$',
  '\\b',
  '\\B',
  '\\G',
  '(?<=a)',
  '(?<!b)',
  '(?<=a|bc)',
  '(?<!a*b)',
  '(?<=^a*)',
];
const times = ['*', '+', '?', '*?', '+?', '*+', '++', '?+'];
const counts = ['{2}', '{1,2}', '{2,}', '{0,8}', '{3,9}?'];

/** `a*` or `a+`, but not `a*?` or `a*+`. */
const endless = /(?<![*+?])[*+](?![*+?])/;

/** Each part is its source, whether it can match nothing, and whether it is only a text or a class, or repeats one. */
class Writer {
  constructor(c) {
    this.c = c;
    this.count = c.below(4);
    this.begun = 0;
    /** The sources of the groups that are finished, by their number. */
    this.groups = new Map();
    /** The groups that only repeat a text or a class. */
    this.repeats = new Set();
  }
  either(depth) {
    const { c } = this;
    const parts = c.some(c.once(3) ? 3 : 1, () => this.list(depth));
    return [
      parts.map(([source]) => source).join('|'),
      parts.some(([, e]) => e),
      parts.length === 1 && parts[0][2],
    ];
  }
  list(depth) {
    const parts = this.c.some(3, () => this.part(depth));
    return [
      parts.map(([source]) => source).join(''),
      parts.every(([, e]) => e),
      parts.length === 1 && parts[0][2],
    ];
  }
  part(depth) {
    const { c } = this;
    const [source, empty, plain] = this.single(depth);
    if (!c.once(2)) return [source, empty, plain];
    // Grammars don't count what can match nothing, and don't repeat it when it has a group.
    if (empty && (/\((?!\?)|\\/.test(source) || tests.includes(source)))
      return [source, empty, plain];
    const body = /^(\[.*\]|\\?.|\(.*\))$/.test(source)
      ? source
      : `(?:${source})`;
    const many = c.pick(empty ? times : [...times, ...counts]);
    return [body + many, empty || /^([*?]|\{0)/.test(many), plain];
  }
  single(depth) {
    const { c } = this;
    const kind = c.below(depth ? 16 : 8);
    if (kind === 0) return [c.pick(tests), true];
    if (kind === 1 && this.groups.size)
      return [`\\${c.pick([...this.groups.keys()])}`, true];
    if (kind === 2 && this.count)
      return [`\\g<${1 + c.below(this.count)}>`, true];
    if (kind < 8) return [c.pick(taking), false, true];
    if (kind < 12) return this.group(depth);
    const [source, empty, plain] = this.either(depth - 1);
    if (kind === 12) return [`(?=${source})`, true];
    if (kind === 13) return [`(?!${source})`, true];
    if (kind === 14) return [`(?:${source})`, empty, plain];
    return [`(?>${source})`, empty];
  }
  group(depth) {
    const number = ++this.begun;
    const [source, empty, plain] = this.either(depth - 1);
    this.groups.set(number, source);
    if (plain && endless.test(source)) this.repeats.add(number);
    return [`(${source})`, empty, plain];
  }
}

/**
 * A pattern, or nothing if it has a group that no grammar has and that ours reads in another way:
 *
 * - One that refers to itself from inside.
 * - One that is called and only repeats a text or a class. Where nothing that comes after such a group can start with
 *   the same, Oniguruma never lets the repeat give anything back, also not where the group is called from elsewhere:
 *   `[^a]\g<1>([ab]+)(c)` finds nothing in `caaabac`, because the call takes `aaaba`. Ours gives back the last `a`.
 */
function attempt(c) {
  const writer = new Writer(c);
  let [source] = writer.either(2);
  // Those that were called and don't exist yet.
  while (writer.begun < writer.count) source += writer.group(1)[0];
  const called = Array.from(source.matchAll(/\\g<(\d)>/g), ([, n]) => +n);
  const differs = called.some(
    (n) => writer.repeats.has(n) || /\\\d/.test(writer.groups.get(n))
  );
  return differs ? undefined : source;
}

export function pattern(c) {
  for (;;) {
    const source = attempt(c);
    if (source) return source;
  }
}

/** A line of the letters that the patterns have. */
export const text = (c) =>
  `${c.some(13, () => c.pick(['a', 'b', 'c', 'a', 'b', 'a', ' '])).join('')}\n`;

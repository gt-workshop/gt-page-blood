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

/** Each part is its source, and whether it can match nothing. */
class Writer {
  constructor(c) {
    this.c = c;
    this.count = c.below(4);
    this.begun = 0;
    /** The sources of the groups that are finished, by their number. */
    this.groups = new Map();
  }
  either(depth) {
    const { c } = this;
    const parts = c.some(c.once(3) ? 3 : 1, () => this.list(depth));
    return [
      parts.map(([source]) => source).join('|'),
      parts.some(([, e]) => e),
    ];
  }
  list(depth) {
    const parts = this.c.some(3, () => this.part(depth));
    return [
      parts.map(([source]) => source).join(''),
      parts.every(([, e]) => e),
    ];
  }
  part(depth) {
    const { c } = this;
    const [source, empty] = this.single(depth);
    if (!c.once(2)) return [source, empty];
    // Grammars don't count what can match nothing, and don't repeat it when it has a group.
    if (empty && (/\((?!\?)|\\/.test(source) || tests.includes(source)))
      return [source, empty];
    const body = /^(\[.*\]|\\?.|\(.*\))$/.test(source)
      ? source
      : `(?:${source})`;
    const many = c.pick(empty ? times : [...times, ...counts]);
    return [body + many, empty || /^([*?]|\{0)/.test(many)];
  }
  single(depth) {
    const { c } = this;
    const kind = c.below(depth ? 16 : 6);
    if (kind < 5) return [c.pick(taking), false];
    if (kind === 5) return [c.pick(tests), true];
    if (kind < 9) return this.group(depth);
    if (kind === 9 && this.groups.size)
      return [`\\${c.pick([...this.groups.keys()])}`, true];
    if (kind === 10 && this.count)
      return [`\\g<${1 + c.below(this.count)}>`, true];
    const [source, empty] = this.either(depth - 1);
    if (kind === 11) return [`(?=${source})`, true];
    if (kind === 12) return [`(?!${source})`, true];
    return [`(?${kind === 13 ? ':' : '>'}${source})`, empty];
  }
  group(depth) {
    const number = ++this.begun;
    const [source, empty] = this.either(depth - 1);
    this.groups.set(number, source);
    return [`(${source})`, empty];
  }
}

/** A pattern, or nothing if a group refers to itself from inside. */
function attempt(c) {
  const writer = new Writer(c);
  let [source] = writer.either(2);
  // Those that were called and don't exist yet.
  while (writer.begun < writer.count) source += writer.group(1)[0];
  const called = Array.from(source.matchAll(/\\g<(\d)>/g), ([, n]) => +n);
  const refers = called.some((n) => /\\\d/.test(writer.groups.get(n)));
  return refers ? undefined : source;
}

export function pattern(c) {
  for (;;) {
    const source = attempt(c);
    if (source) return source;
  }
}

/**
 * A pattern with its calls written out, as `(?:..)`. Nothing if a group calls itself, since that has no end, and the pattern
 * itself if it has no calls.
 */
export function withoutCalls(source) {
  const groups = [];
  const open = [];
  Array.from(source).forEach((c, i) => {
    if (c === '(') open.push([i, source[i + 1] !== '?' && groups.push('')]);
    if (c !== ')') return;
    const [from, number] = open.pop();
    if (number) groups[number - 1] = source.slice(from + 1, i);
  });
  let out = source;
  for (let depth = 0; depth < 4; depth++)
    out = out.replace(
      /\\g<(\d)>/g,
      (_, number) => `(?:${groups[number - 1].replace(/\((?!\?)/g, '(?:')})`
    );
  return out.includes('\\g') ? undefined : out;
}

/** A line of the letters that the patterns have. */
export const text = (c) =>
  `${c.some(13, () => c.pick(['a', 'b', 'c', 'a', 'b', 'a', ' '])).join('')}\n`;

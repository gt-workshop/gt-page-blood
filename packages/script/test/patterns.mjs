// Random uses of regular expressions. The patterns are right most of the time, and the texts have what they look for.

/** What every program begins with. `show` also writes what a match has besides its list. */
const START = String.raw`const show = (v) => {
  if (v === null || typeof v !== 'object') return typeof v === 'string' ? JSON.stringify(v) : String(v);
  if (!Array.isArray(v)) return '{' + Object.keys(v).map((key) => key + ':' + show(v[key])) + '}';
  const list = '[' + Array.from(v, show) + ']';
  return 'index' in v ? list + v.index + show(v.groups) + show(v.indices) + show(v.indices?.groups) : list;
};
const go = (use) => { try { return show(use()) } catch (e) { return e.name } };
class Own extends RegExp {}
class Asked extends RegExp { exec(text) { return super.exec(text) } }
const out = [];
`;
/** What is done with a pattern `re` and a text `t`. `BY` is a text to put in, and `MOST` a limit. */
const USES = `
re.exec(t)
[re.exec(t), re.lastIndex, re.exec(t), re.lastIndex, re.exec(t), re.lastIndex]
[re.test(t), re.lastIndex, re.test(t), re.lastIndex]
t.match(re)
[...t.matchAll(re)]
t.search(re)
t.split(re)
t.split(re, MOST)
t.replace(re, BY)
t.replaceAll(re, BY)
t.replace(re, (...all) => '<' + show(all) + '>')
[re.source, re.flags, String(re), new RegExp(re).source, new RegExp(re.source, re.flags).source]
`
  .trim()
  .split('\n');

const COMMON = [...'aaabbcAB1 \n'];
const RARE = [...'ksS_-.éÉßẞſ\u212aΣςσ😀𐐀𐐨\u2028ǆǅ中', '\ud83d', '\ude00'];
const COUNTS =
  '* + ? * + {2} {1,2} {0,2} {2,} {0} {1} {0,1} {3,5} *? +? ?? {1,2}? {2,}?'.split(
    ' '
  );
const LOOKS = ['(?=', '(?!', '(?<=', '(?<!'];
const CHANGES = ['(?i:', '(?-i:', '(?m:', '(?s:', '(?s-m:', '(?i-s:'];
const KINDS = ['\\d', '\\D', '\\w', '\\W', '\\s', '\\S'];
const PROPERTIES = '\\p{L} \\p{Ll} \\P{Lu} \\p{Script=Greek}'.split(' ');
/** What a set can have with the flag `v`: texts of more than one character. */
const TEXTS = [
  '\\q{ab|a|}',
  '\\q{abc|bc|😀a}',
  '\\p{RGI_Emoji}',
  '\\p{Emoji_Keycap_Sequence}',
];
const PARTS = "$1 $2 $& $$ $' $` $<n1> $<n2> $ $10 $0 $01 x ab".split(' ');
/** A character as it has to be in a pattern. */
const literal = (c) => (c === '-' || c === '.' ? `\\${c}` : c);

export class Patterns {
  constructor(chance) {
    this.chance = chance;
  }
  program() {
    const uses = Array.from({ length: 12 }, () => this.use());
    return `${START}${uses.join('\n')}\nout.join('\\n')`;
  }
  use() {
    const { chance } = this;
    const { source, flags } = this.pattern();
    const given = `${JSON.stringify(source)}, '${flags}'`;
    const made = chance.pick([
      `new RegExp(${given})`,
      `new RegExp(${given})`,
      `new Own(${given})`,
      `new Asked(${given})`,
      `Object.assign(new RegExp(${given}), { x: 1 })`,
    ]);
    const start = chance.is(0.2)
      ? `re.lastIndex = ${chance.pick([0, 1, 2, 5, 40, -1, `'1'`])}; `
      : '';
    const by = chance.some(5, () => chance.pick(PARTS)).join('');
    const use = chance
      .pick(USES)
      .replace('BY', () => JSON.stringify(by))
      .replace('MOST', () => chance.pick([0, 1, 2, 3, -1, 1.5]));
    const text = JSON.stringify(this.text(chance.pick([5, 12, 30])));
    return `out.push(go(() => { const re = ${made}, t = ${text}; ${start}return [${use}, re.lastIndex] }));`;
  }
  text(most) {
    return Array.from({ length: this.chance.below(most) }, () =>
      this.character(0.25)
    ).join('');
  }
  character(rare) {
    return this.chance.pick(this.chance.is(rare) ? RARE : COMMON);
  }

  pattern() {
    const { chance } = this;
    this.groups = 0;
    this.names = [];
    this.depth = 0;
    this.mode = chance.pick(['', '', '', 'u', 'u', 'v']);
    const source = this.choice();
    const flags = [...'gimsyd'].filter((_, i) =>
      chance.is([0.6, 0.35, 0.2, 0.2, 0.1, 0.1][i])
    );
    return { source, flags: flags.join('') + this.mode };
  }
  choice() {
    const ways = this.chance.is(0.25) ? 2 + this.chance.below(2) : 1;
    return Array.from({ length: ways }, () =>
      this.terms(this.chance.below(4) + (ways > 1 ? 0 : 1))
    ).join('|');
  }
  terms(count) {
    return Array.from({ length: count }, () => this.term()).join('');
  }
  term() {
    const part = this.part();
    const isPlace = this.mode
      ? /^(\^|\$|\\b|\\B|\(\?<?[=!])/
      : /^(\^|\$|\\b|\\B|\(\?<[=!])/;
    if (isPlace.test(part) || !this.chance.is(0.35)) return part;
    return part + this.chance.pick(COUNTS);
  }
  part() {
    const { chance } = this;
    const kind = chance.below(20);
    if (kind < 8) return literal(this.character(0.3));
    if (kind < 9) return '.';
    if (kind < 11) return this.set(true);
    if (kind < 12)
      return chance.pick(this.mode ? [...KINDS, ...PROPERTIES] : KINDS);
    if (kind < 13) return chance.pick(['^', '$', '\\b', '\\B']);
    if (kind < 14) return this.again();
    return this.depth > 3 ? 'a' : this.group(kind);
  }
  /** What a group matched, once more. */
  again() {
    const { chance, names } = this;
    if (names.length && chance.is(0.4)) return `\\k<${chance.pick(names)}>`;
    const group = 1 + chance.below(3);
    return group <= this.groups || !this.mode ? `\\${group}` : 'a';
  }
  group(kind) {
    const { chance } = this;
    this.depth++;
    let start = '(?:';
    if (kind < 16) {
      const name = `n${++this.groups}`;
      const isNamed = chance.is(0.15);
      if (isNamed) this.names.push(name);
      start = isNamed ? `(?<${name}>` : '(';
    } else if (kind > 17) start = chance.pick(kind < 19 ? LOOKS : CHANGES);
    const group = `${start}${this.choice()})`;
    this.depth--;
    return group;
  }
  /** A set of characters. One that is negated can't have longer texts. */
  set(canHaveTexts) {
    const { chance } = this;
    const isNegated = chance.is(0.25);
    const withTexts = canHaveTexts && !isNegated;
    const members = Array.from({ length: chance.below(4) }, () =>
      this.member(withTexts)
    );
    const isJoined = this.mode === 'v' && members.length > 1 && chance.is(0.4);
    // Between these signs, a range needs brackets of its own.
    const all = isJoined
      ? members
          .map((m) => (/^[^\\[]./u.test(m) ? `[${m}]` : m))
          .join(chance.pick(['&&', '--']))
      : members.join('');
    return `${isNegated ? '[^' : '['}${all}]`;
  }
  member(withTexts) {
    const { chance } = this;
    const kind = chance.below(10);
    if (kind < 4) return literal(this.character(0.5));
    if (kind < 7) {
      const ends = [this.character(0.5), this.character(0.5)];
      ends.sort((a, b) => a.codePointAt(0) - b.codePointAt(0));
      return ends.map(literal).join('-');
    }
    if (kind < 8) return chance.pick(KINDS);
    if (this.mode !== 'v') return chance.pick(['a-c', 'A-Z', 'a-z']);
    if (kind < 9) return chance.pick(PROPERTIES);
    return withTexts && chance.is(0.5)
      ? chance.pick(TEXTS)
      : this.set(withTexts);
  }
}

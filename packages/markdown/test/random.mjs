// Random texts that are dense with what Markdown looks at.

/** A new seed for every run, unless SEED says which. */
export const seed = Number(
  process.env.SEED ?? Math.floor(Math.random() * 2 ** 32)
);

/** Chance that can be repeated. `pick` takes one of a list, and `below` a whole number. */
export class Chance {
  constructor(of = seed) {
    this.state = of >>> 0;
  }
  next() {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  }
  below(n) {
    return Math.floor(this.next() * n);
  }
  is(share) {
    return this.next() < share;
  }
  pick(items) {
    return items[this.below(items.length)];
  }
  /** Up to `most` of something, and mostly few. */
  some(most, make) {
    const count = Math.floor(this.next() * this.next() * (most + 1));
    return Array.from({ length: count }, make);
  }
}

const words = (text) => text.split(' ');
const EMPTY = Array(6).fill('');

/** What a line can start with. */
const STARTS = [
  ...words('> - * + - + [^b]:'),
  ...['> ', '- ', '* ', '+ ', '1. ', '2. ', '1) ', '10. ', '[^a]: '],
  ...[' ', '  ', '   ', '    ', '     ', '      '],
  ...['\t', '>\t', '-\t', '1.\t'],
  ...EMPTY,
];
/** What makes a block of a line. */
const LINES = [
  ...['a', 'b c', '# a', '## b #', '###### c ##', '#', '#a'],
  ...['---', '***', '___', '- - -', '===', '=', '--', '-', '*'],
  ...['```', '~~~', '````', '```js', '``` a b', '~~~ `x', '```a`', '~~~~'],
  ...['|', '| a |', 'a | b', '|-|', '|-|-|', '-|-', ':-', ':-:', '-:|:-'],
  ...['| - |', '|a\\|b|', '| a | b | c |', '||'],
  ...['<div>', '</div>', '<b>', '</b>', '<b a="c">', '<a b=c=d>', '<b/>'],
  ...['<div/>', '<a', '<p', '<p>', '<pre', '</pre>', '<script>', '</script>'],
  ...['<textarea>a</textarea>', '<!--', '-->', '<!-- a -->', '<?', '?>'],
  ...['<?a?>', '<!A', '>', '<![CDATA[', ']]>', ']]]>'],
  ...['[a]: b', '[b]:', '[a]: <b> "c"', "[A b]: c 'd", '"c"', "'d'", '(e)'],
  ...['[a', ']: b', '[c]: d "e" f', '[]: a', '[d]: e "f"  ', '[ä]: b'],
  ...['[^a]: b', '[^a]', '[^ä]:\tb'],
  ...['\\', 'a  ', ' ', '  a', '    a', '\ta', '&amp;', '1.', '2.', '3)'],
  ...['0. a', '123456789. a', '1234567890. a', 'ä', '😀'],
];
/** The same in MDX. */
const MDX_LINES = [
  ...['<A>', '</A>', '<A/>', '<a>', '</a>', '<></>', '<>', '</>', '<A', '/>'],
  ...['<A b="c" d>', '<A b={1}>', '<A {...b}>', '<A b="c', 'd" e={`', '`}/>'],
  ...['<A>b</A>', '<A> <B/> </A>', '<A>{b}</A>', '{a}', '{', '}', '{a', 'b}'],
  ...['{/* a', '*/}', '{/* a */}', '{`', '`}', '{a} b', '<A/> b', '<A/>{b}'],
  ...['{() => {', '}}', '{[', ']}', '{{a: 1}}', '{a}<B/>', '< a', '>', '<a.b>'],
  ...['import a from "b"', 'import {a, b} from "c"', 'import', 'import(a)'],
  ...['export const a = 1', 'export const b = {', 'export {a}', '}', '};', ')'],
  ...['export default a', 'export const c = `', 'export const d = (', 'a = 1'],
  ...['export * from "a"', 'import * as c from "d"', 'importa', 'export\tb'],
];
/** Mostly one line ending, but also blank lines with something in them. */
const ENDINGS = [
  ...Array(8).fill('\n'),
  ...['\n\n', '\n\n', '\n\n\n', '\r\n', '\r', '\n \n', '\n  \n', '\n\t\n'],
  ...['\n    \n', '\n     \n', '\n>\n', '\n> \n', '\n>  \n'],
];

/** What the inside of a line is made of. */
const BITS = [
  ...words('a b c d e w h www http .com a_b _a.b . , : / - + ? | . @ ://'),
  ...[' ', ' ', '  ', '\t', 'c d'],
  ...words('* * ** ** *** _ _ __ ___ ~ ~~ ~~ ~~~ ` ` `` ```'),
  ...words('[ [ ] ] ![ ! ( ) ](b) ](b(c)) ]( ][a] ][] ][b] [a] [b] [ä]'),
  ...['](<b c> "d")', "](b 'c')", '](b (c))', '[x]', '[ ]'],
  ...words('[^a] ![^a] [^b] [^'),
  ...['<b>', '</b>', '<b', '<b a="c">', "<b a='", '<b a="', '">', "'", '"'],
  ...['<!--', '-->', '<!-- a -->', '<?', '?>', '<!A', '<![CDATA[', ']]>'],
  ...['<a@b.c>', '<http://a.b>', '<a:b', '>', '<', '/>'],
  ...words('\\ \\\\ \\* \\_ \\[ \\] \\` \\< \\& \\| \\~ \\!'),
  ...words('&amp; &#42; &#x5b; &copy &nope; & ; &nbsp; &ouml;'),
  ...words(
    'www.a.b www. WWW.a http://a.b https://a.b/c?d=e&f; HTTP:// http://'
  ),
  ...words('a@b.c @b.c a@ mailto:a@b.c xmpp:a@b.c/d xmpp: mailto:'),
  ...['ä', '😀', '\u00a0', '—', '€', '\u3000', '\0', '\ufeff'],
];
/** The same in MDX. */
const MDX_BITS = [
  ...['<a>', '<a>', '</a>', '</a>', '<b>', '</b>', '<a/>', '<>', '</>', '<a'],
  ...['</', '< a>', '<a.b>', '</a.b>', '<a:b>', '<a . b>', '<ä>', '<a-b/>'],
  ...[' b', ' b=', '"c"', "'d'", '"&amp;&#128;&copyx;"', '"c\n  d"', '"', ' ='],
  ...[' b="c"', ' b:c="d"', ' b={c}', ' {...c}', ' {...c, d}', ' {c}', ' b={}'],
  ...['{', '}', '{a}', '{a}', '{a}', '{}', '{ }', '{/* } */}', '{{}}', '{{'],
  ...['{"}"}', '{`}`}', '{`${a}`}', '{<a>}</a>}', '{a // }\n}', '{a b}', '{1}'],
  ...['{a\n  b}', '{\n\t\t`a`}', '{[1, 2]}', '{["a", "b"]}', '{"a"}', '{true}'],
  ...['{a => {}}', '{{a: {b: 1}}}', '/', '//', '/*', '*/', '=', '=>', '(', ')'],
];
const ATTRIBUTES = [
  ...[
    ' b',
    ' b="c"',
    " b='c'",
    ' b:c="&lt;"',
    ' b = "c"',
    '\nb="c"',
    '\n  b={1}',
  ],
  ...[' b={c}', ' b={"c"}', ' b={`\n  c\n`}', ' b={{c: {d: 1}}}', ' {...c}'],
  ...[' b={() => {\n    c()\n  }}', ' b={<c d="e">{f}</c>}', ' b={["c", "d"]}'],
  ...[
    ' b="c\n  d"',
    ' b={[\n  {c: 1},\n  {c: 2}\n]}',
    ' b={-1}',
    ' items={[]}',
  ],
];
const CONTENTS = [
  ...['a', 'a *b* c', '- a\n- b', '# a', '> a\n> b', '```js\n<a>\n```', '---'],
  ...[
    'a\nb',
    '{a}',
    '{a.map((b) => <c key={b}>{b}</c>)}',
    '{/* a */}',
    '`<a>`',
  ],
  ...[
    '| a | b |\n|-|-|\n| {c} | <d/> |',
    '[a](b)',
    '![a <b>c</b>](d)',
    '**a**',
  ],
  ...['1. a\n\n   b\n2. c', 'a {b} c <d/> e', '<A>b</A> <A>c</A>', '- [x] a'],
];
const DEFINITIONS = [
  ...['[a]: b', '[a]: <c d> "e"', '[b]: c', '[a b]: c', '[ä]: d'],
  ...['[^a]: d', '[^b]: e *f*'],
];
const LINE_ENDS = [
  ...['\n', '\n', '\n', '\r\n', '\r', '  \n', ' \n', '\\\n', '\t\n'],
  ...['\n  ', '\n\t', '\n> ', '\n>\t', '\n    ', '   \n   '],
];
/** What can come before such a text, and boxes in every place. */
const HEADS = [
  ...['# ', '## ', '> ', '- ', '1. ', '- [ ] ', '- [x] ', '- [X]\t'],
  ...['-\n  [x] ', '- [x]\n  ', '- [a]: b\n  [ ] ', '- > [x] ', '> - [x] '],
  ...['-  [x] ', '- [x]  \n  ', '-\n[x] ', '- a\n\n  -\n  [ ] ', '- \n  [x] '],
  ...['> -\n> [x] ', '- -\n  [x] ', '1.\n   [ ]\n   ', '- [\n  ', '- [\n  ] '],
];

/** What can be between two words of a module, where a blank line may end it. */
const GAPS = [
  ...Array(12).fill(' '),
  ...['\n', '\n', '\n\n', '\n\n', '\n\n\n', '\r\n\r\n', '\n \t\n'],
  ...[' // a\n', ' // a\n\n', '/* a */', '/*\n\n*/', '\n\n/* a\n\n */\n\n'],
];
const VALUES = words('a b.c 1 "d" \'e\' `f` /[g]/ true null () => a a++ !a');

/** Random lines of `import` and `export`. They are right most of the time. */
class Modules {
  constructor(chance) {
    this.chance = chance;
    this.names = 0;
  }
  name() {
    return this.chance.is(0.97) ? `n${this.names++}` : 'a';
  }
  /** The words of a value. They are apart where a gap can be. */
  value(depth = 3) {
    const { chance } = this;
    if (!depth || chance.is(0.25)) return [chance.pick(VALUES)];
    const inner = () => this.value(depth - 1);
    const many = () => chance.some(6, () => [...inner(), ',']).flat();
    return chance.pick([
      () => ['[', ...many(), ']'],
      () => [
        '{',
        ...chance.some(6, () => ['a', ':', ...inner(), ',']).flat(),
        '}',
      ],
      () => ['(', ...inner(), ')'],
      () => ['(', 'a', ',', 'b', ')', '=>', '(', ...inner(), ')'],
      () => ['async', 'a =>', '{', ...this.body(depth), '}'],
      () => [...inner(), chance.pick(words('+ / && ?? , < in')), ...inner()],
      () => ['(', ...inner(), ')', '?', ...inner(), ':', ...inner()],
      () => ['a', '(', ...many(), ')', '.', 'b', '[', ...inner(), ']'],
      () => ['`a\n\n${', ...inner(), '}', '\n\nb`'],
      () => [
        '<A',
        'b',
        '=',
        '{',
        ...inner(),
        '}',
        '>',
        'c',
        '{',
        ...inner(),
        '}',
        '</A',
        '>',
      ],
      () => ['<A', '{', '...a', '}', '/>'],
      () => ['function', '(', 'a', ')', '{', ...this.body(depth), '}'],
      () => ['class', 'extends', 'a', '{', 'b', '=', ...inner(), ';', '}'],
      () => ['new', 'a', '.', 'b'],
    ])();
  }
  body(depth) {
    return this.chance
      .some(4, () => ['let', this.name(), '=', ...this.value(depth - 1), ';'])
      .flat();
  }
  statement() {
    const { chance } = this;
    const name = this.name();
    return chance.pick([
      () => ['import', name, 'from', '"a"'],
      () => [
        'import',
        '{',
        'b',
        'as',
        name,
        ',',
        this.name(),
        '}',
        'from',
        '"a"',
      ],
      () => ['import', '*', 'as', name, 'from', '"a"'],
      () => ['export const', name, '=', ...this.value()],
      () => ['export const', name, '=', ...this.value()],
      () => ['export let', name, ',', this.name(), '=', ...this.value()],
      () => ['export default', ...this.value()],
      () => ['export function', name, '(', 'a', ')', '{', ...this.body(3), '}'],
      () => [
        'export class',
        name,
        'extends',
        'a',
        '{',
        'b',
        '(',
        ')',
        '{',
        '}',
        '}',
      ],
      () => ['export', '{', chance.pick(['a', 'n0', 'n1']), 'as', name, '}'],
      () => ['export', '*', 'from', '"a"'],
      () => ['export', '{', 'a', 'as', name, '}', 'from', '"b"'],
    ])();
  }
  /** Puts gaps between words, and only spaces between the first two. */
  join(parts, gaps) {
    const gap = (i) => (i > 1 ? this.chance.pick(gaps) : i ? ' ' : '');
    return parts.map((part, i) => gap(i) + part).join('');
  }
  text() {
    const { chance } = this;
    let out = '';
    for (let i = 1 + chance.below(5); i > 0; i--) {
      const parts = this.statement();
      if (chance.is(0.06)) parts.splice(chance.below(parts.length + 1), 1);
      out += this.join(parts, chance.is(0.3) ? [' '] : GAPS);
      out += chance.pick(['\n', '\n', ';\n', '; ', '\n\n', '\n\n']);
    }
    return out;
  }
  /** A value with gaps that stay in a paragraph. */
  code() {
    const parts = this.value();
    if (this.chance.is(0.1))
      parts.splice(this.chance.below(parts.length + 1), 1);
    return this.join(parts, [' ', ' ', '', '\n', '/* } */', ' // }\n']);
  }
}

/** Random texts for one way of reading. */
export class Texts {
  constructor(chance, way) {
    this.chance = chance;
    const isMdx = way === 'mdx' || way === 'tags';
    this.hasElements = isMdx;
    this.lines = isMdx ? [...LINES, ...MDX_LINES, ...MDX_LINES] : LINES;
    this.bits = isMdx ? [...BITS, ...MDX_BITS, ...MDX_BITS] : BITS;
  }

  /** Lines that start blocks inside of each other. */
  blocks() {
    const { chance } = this;
    const lines = chance.some(13, () => {
      const start = chance.some(3, () => chance.pick(STARTS)).join('');
      const end = chance.is(0.15) ? chance.pick([' ', '  ', '\t', '\\']) : '';
      return start + (chance.is(0.9) ? chance.pick(this.lines) : '') + end;
    });
    return (
      (chance.is(0.05) ? '---\n' : '') +
      lines.map((line) => line + chance.pick(ENDINGS)).join('') +
      (chance.is(0.5) ? chance.pick(this.lines) : '')
    );
  }

  /** One or a few paragraphs, dense with what is in lines. */
  inline() {
    const { chance } = this;
    const bits = chance.some(24, () =>
      chance.pick(chance.is(0.08) ? LINE_ENDS : this.bits)
    );
    const definitions = chance.some(3, () => `\n\n${chance.pick(DEFINITIONS)}`);
    return (
      (chance.is(0.05) ? '\ufeff' : '') +
      (chance.is(0.12) ? chance.pick(HEADS) : '') +
      bits.join('') +
      definitions.join('')
    );
  }

  /** Elements inside of each other that are mostly right, as people write them. */
  element(depth = 0) {
    const { chance } = this;
    const name = chance.pick(['A', 'Tab', 'a.b', 'b', 'x:y', '']);
    const attributes = name
      ? chance.some(3, () => chance.pick(ATTRIBUTES))
      : [];
    const open = `<${name}${attributes.join('')}`;
    if (chance.is(0.25) && name) return `${open}${chance.pick(['/', ' /'])}>`;
    const inside = () =>
      chance.is(0.6) && depth < 4
        ? this.element(depth + 1)
        : chance.pick(chance.is(0.5) ? CONTENTS : this.bits);
    const parts = chance.some(5, inside);
    if (chance.is(0.4)) return `${open}>${parts.join('')}</${name}>`;
    const indent = chance.pick(['', '  ', '  ', '    ', '\t', '- ', '> ']);
    const end = () => chance.pick(['\n', '\n\n', '\n\n']);
    const body = parts
      .map((part) => `${end()}${part}`)
      .join('')
      .replace(/\n(?=.)/g, `\n${indent}`);
    return `${open}>${body}${end()}</${name}>`;
  }

  /** A module, and sometimes something else before and after it. */
  module() {
    const { chance } = this;
    const text = new Modules(chance).text();
    const before = chance.is(0.2) ? `${this.blocks()}\n\n` : '';
    return before + text + (chance.is(0.5) ? `\n\n${this.blocks()}` : '');
  }

  /** JavaScript in every place that has braces for it, also in a quote or a list. */
  script() {
    const { chance } = this;
    const modules = new Modules(chance);
    const code = () => modules.code();
    const text = chance.pick([
      () => `{${code()}}`,
      () => `a {${code()}} b`,
      () => `<A b={${code()}} c/>`,
      () => `a <A b={${code()}}>{${code()}}</A>`,
      () => `<A {...${code()}} c>d</A>`,
      () => `a <A {...${code()}}/> {${code()}}`,
      () => `<A {${code()}, ${code()}}/>`,
      () => `<A {a: ${code()}, ${code()}}/>`,
    ])();
    const start = chance.pick(['', '', '', '> ', '- ', '1. ']);
    const next = { '> ': '> ', '- ': '  ', '1. ': '   ' }[start] ?? '';
    return (
      start + text.replace(/\n/g, () => `\n${chance.is(0.97) ? next : ''}`)
    );
  }

  /** A table or other blocks with such text in them. */
  mixed() {
    const { chance } = this;
    if (chance.is(0.15)) {
      const cell = () => this.inline().replace(/[\r\n]+/g, ' ');
      const row = () => `| ${cell()} | ${cell()} |`;
      return `${row()}\n|-|-|\n${row()}\n\n${chance.pick(DEFINITIONS)}`;
    }
    const blocks = this.blocks();
    const at = chance.below(blocks.length + 1);
    if (chance.is(0.4))
      return blocks.slice(0, at) + this.inline() + blocks.slice(at);
    const end = () => chance.pick(ENDINGS);
    return blocks + end() + this.inline() + end() + this.blocks();
  }

  any() {
    const share = this.chance.next();
    if (this.hasElements && share > 0.95) return this.module();
    if (this.hasElements && share > 0.9) return this.script();
    if (this.hasElements && share > 0.7) return this.element();
    if (share < 0.3) return this.blocks();
    return share < 0.75 ? this.inline() : this.mixed();
  }

  /** A text with a few random changes, and with parts of others in it. */
  changed(text, others) {
    const { chance } = this;
    for (const _ of Array(1 + chance.below(4))) {
      const at = chance.below(text.length + 1);
      const end = at + chance.below(chance.is(0.8) ? 4 : 60);
      const other = chance.pick(others);
      const start = chance.below(other.length);
      const piece = chance.pick([
        '',
        chance.pick(this.bits),
        chance.pick(ENDINGS) + chance.pick(STARTS),
        chance.pick(STARTS) + chance.pick(this.lines),
        other.slice(start, start + chance.below(40)),
      ]);
      text = text.slice(0, at) + piece + text.slice(end);
    }
    return text;
  }
}

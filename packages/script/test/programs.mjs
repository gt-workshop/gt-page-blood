// Random JavaScript: programs from a grammar that is right most of the time, and small changes to any text.

const NAMES =
  'async await yield let of get set static arguments eval undefined \\u0061b __proto__'.split(
    ' '
  );
const KEYWORDS =
  'break case catch class const continue debugger default delete do else export extends false finally for function if import in instanceof new null return super switch this throw true try typeof var void while with'.split(
    ' '
  );
const SIGNS =
  '( ) [ ] { } ${ ` , ; : . ... ? ?. => = += **= ??= &&= ||= >>>= ++ -- ! ~ || && ?? | ^ & == !== < > <= >= << >> >>> + - * / % ** # @ \\ " \''.split(
    ' '
  );
const LITERALS =
  '"a" \'b\\n\' "\\u{61}" "\\08" `a` `\\u` `${a}` 1 0 08 010 1_0 1__0 1n 0x1f 0b12 .5 5. 1e3 1e /a/ /[/]/g /a/gg'.split(
    ' '
  );
const ELEMENTS = '</a> <a> <a /> <> </> <a.b <a:b'.split(' ');
const PHRASES = [
  '"use strict"',
  'async function',
  'function*',
  'new.target',
  'import.meta',
  'import(',
  'for (',
  'for await (',
  'if (',
  '() =>',
  'async () =>',
  '({',
  '})',
  '([',
  '])',
  'a: ',
  'a = 1',
  '...a',
  'get a() {}',
  'set a(b) {}',
  'static {',
  'class A extends B {',
  'super(',
  'super.a',
  'let a',
  'var a',
  'const a = 1',
  'export {',
  'export default',
  'import a from "a"',
  'export * from "a"',
  'case 1:',
  'default:',
  'catch (a) {',
  'try {',
  '<!--',
  '-->',
  '//',
  '/*',
  '*/',
];
const ODD = [
  '\n',
  '\u2028',
  ' ',
  '\t',
  '\u00a0',
  'é',
  '𝒳',
  '\u200d',
  'v\\u0061r',
  '#a',
  'enum',
  'package',
  'constructor',
];
const PIECES = [
  ...SIGNS,
  ...SIGNS,
  ...KEYWORDS,
  ...NAMES,
  ...LITERALS,
  ...ELEMENTS,
  ...PHRASES,
  ...ODD,
  'a',
  'b',
  'x',
];

/** `source` with a few words or signs added, removed, repeated or moved. */
export function change(source, chance, times) {
  let parts =
    source.match(/\s+|[\p{ID_Continue}$]+|=>|\.\.\.|[^\s\p{ID_Continue}$]/gu) ??
    [];
  for (let i = 0; i < times; i++) {
    const at = chance.below(parts.length + 1);
    const other = chance.below(parts.length + 1);
    const ways = [
      () => parts.splice(at, 1 + chance.below(2)),
      () => parts.splice(at, 0, chance.pick(PIECES)),
      () => parts.splice(at, 0, ` ${chance.pick(PIECES)} `),
      () => parts.splice(at, 1, chance.pick(PIECES)),
      () =>
        parts.splice(at, 0, ...parts.slice(other, other + 1 + chance.below(6))),
      () => ([parts[at], parts[other]] = [parts[other] ?? '', parts[at] ?? '']),
    ];
    if (chance.is(0.04)) parts = parts.slice(0, at);
    else chance.pick(ways)();
  }
  return parts.join('');
}

/** Random values, statements and programs. `depth` says how much can be inside them. */
export class Programs {
  constructor(chance, { elements = false, module = true } = {}) {
    this.chance = chance;
    this.elements = elements;
    this.module = module;
  }
  /** One of several ways to write something. */
  one(...ways) {
    const way = this.chance.pick(ways);
    return typeof way === 'function' ? way() : way;
  }
  maybe(share, write) {
    return this.chance.is(share)
      ? typeof write === 'function'
        ? write()
        : write
      : '';
  }
  list(most, write, between = ', ') {
    return Array.from({ length: this.chance.below(most + 1) }, write).join(
      between
    );
  }

  name() {
    return this.chance.is(0.85)
      ? this.one('a', 'b', 'c', 'x', 'y')
      : this.chance.pick(NAMES);
  }
  key(depth) {
    const words = [
      'if',
      '"a b"',
      "'__proto__'",
      '1',
      '0x1f',
      '1n',
      '__proto__',
      'constructor',
      'get',
      'async',
    ];
    return this.one(
      () => this.name(),
      () => this.name(),
      () => this.chance.pick(words),
      () => `[${this.value(depth - 1)}]`
    );
  }

  // What a value can be assigned to.

  target(depth) {
    if (depth <= 0 || this.chance.is(0.5)) return this.name();
    const inner = depth - 1;
    const rest = (what) => this.maybe(0.2, () => `, ...${what}`);
    const part = () =>
      this.one(
        () => `${this.key(inner)}: ${this.part(inner)}`,
        () => this.name(),
        () => `${this.name()} = ${this.value(inner)}`
      );
    return this.one(
      () =>
        `[${this.list(3, () => this.one(() => this.part(inner), ''))}${rest(this.target(inner))}]`,
      () => `{${this.list(3, part)}${rest(this.name())}}`
    );
  }
  part(depth) {
    return (
      this.target(depth) + this.maybe(0.3, () => ` = ${this.value(depth - 1)}`)
    );
  }
  params(depth) {
    return (
      this.list(3, () => this.part(depth)) +
      this.maybe(0.15, () => `${this.maybe(0.5, ', ')}...${this.target(depth)}`)
    );
  }

  // Values.

  value(depth) {
    if (depth <= 0) return this.unit(0);
    const inner = depth - 1;
    const value = () => this.value(inner);
    const operators =
      '+ - * / % ** == !== < > <= in instanceof & | ^ << >>> && || ?? ,'.split(
        ' '
      );
    const prefixes = [
      '-',
      '+',
      '!',
      '~',
      'typeof ',
      'void ',
      'delete ',
      '++',
      '--',
      'await ',
      'yield ',
      'yield* ',
    ];
    return this.one(
      () => this.unit(depth),
      () => this.unit(depth),
      () => `${value()} ${this.chance.pick(operators)} ${value()}`,
      () => this.chance.pick(prefixes) + value(),
      () => this.unit(inner) + this.one('++', '--', '\n++'),
      () => `${this.target(inner)} = ${value()}`,
      () =>
        `${this.unit(inner)} ${this.one('=', '+=', '**=', '??=', '&&=', '>>>=')} ${value()}`,
      () => `${value()} ? ${value()} : ${value()}`,
      () => this.arrow(depth),
      () => this.arrow(depth),
      () => `#a in ${this.unit(inner)}`,
      () => `(${this.target(inner)}) = ${value()}`
    );
  }
  unit(depth) {
    if (depth <= 0)
      return this.one(
        'a',
        'b',
        'x',
        '1',
        '"a"',
        'this',
        'null',
        'true',
        '.5',
        '0b11',
        '1_000',
        '1e3',
        "'\\x41'"
      );
    const inner = depth - 1;
    const unit = () => this.unit(inner);
    const value = () => this.value(inner);
    const item = () => this.one(value, value, () => `...${value()}`);
    return this.one(
      () => this.name(),
      () => `(${value()})`,
      () => `[${this.list(3, () => this.one(item, ''))}]`,
      () => this.object(depth),
      () =>
        this.fn(
          depth,
          this.maybe(0.5, () => this.name())
        ),
      () =>
        this.classOf(
          depth,
          this.maybe(0.5, () => this.name())
        ),
      () => this.template(depth),
      () => this.regex(),
      () =>
        `${unit()}.${this.one(this.name(), '#a', 'if', 'class', 'function')}`,
      () => `${unit()}[${value()}]`,
      () => `${unit()}(${this.list(2, item)})`,
      () => `new ${unit()}${this.maybe(0.7, () => `(${this.list(2, item)})`)}`,
      () =>
        `${unit()}?.${this.one(
          'a',
          () => `[${value()}]`,
          () => `(${value()})`,
          '#a',
          '`a`'
        )}`,
      () => unit() + this.template(depth),
      () =>
        this.one(
          'new.target',
          'import.meta',
          () => `import(${value()})`,
          () => `super.${this.name()}`,
          () => `super(${value()})`
        ),
      () => (this.elements ? this.element(depth) : this.name())
    );
  }
  object(depth) {
    const inner = depth - 1;
    const item = () =>
      this.one(
        () => `${this.key(inner)}: ${this.value(inner)}`,
        () => this.name(),
        () => this.method(inner),
        () => `...${this.value(inner)}`,
        () => this.name() + this.maybe(0.1, () => ` = ${this.value(inner)}`)
      );
    return `{${this.list(3, item)}${this.maybe(0.1, ',')}}`;
  }
  template(depth) {
    const hole = () => `\${${this.value(depth - 1)}}`;
    return `\`${this.list(3, () => this.one('a', '\\n', '$', '\\u0041', '\r\n', '{', '}', hole, hole), '')}\``;
  }
  regex() {
    const patterns = [
      'a',
      '[/]',
      'a+b*',
      '(a)|(?<b>c)',
      '\\/',
      '(?<=a)b',
      '\\p{L}',
      '[a-z]',
      '=',
      '(?i:a)',
      '[',
      '(',
    ];
    return `/${this.chance.pick(patterns)}/${this.one('', 'g', 'gi', 'u', 'v', 'x', 'yy')}`;
  }
  element(depth) {
    const inner = depth - 1;
    const name = this.one('a', 'b-c', 'A', 'a.b', 'a:b', 'this', '');
    const attribute = () =>
      this.one(
        'a',
        'a="b"',
        "b-c='&amp;'",
        'a:b="c"',
        () => `a={${this.value(inner)}}`,
        () => `{...${this.value(inner)}}`,
        () => `a=${this.element(0)}`
      );
    const attributes = name ? this.list(2, attribute, ' ') : '';
    if (name && (depth <= 0 || this.chance.is(0.4)))
      return `<${name} ${attributes}/>`;
    const child = () =>
      this.one(
        'text ',
        '&nbsp;',
        '{/* a */}',
        '{}',
        '\n',
        () => `{${this.value(inner)}}`,
        () => this.element(inner),
        () => this.maybe(0.1, '>')
      );
    return `<${name} ${attributes}>${depth > 0 ? this.list(3, child, '') : ''}</${this.chance.is(0.97) ? name : 'a'}>`;
  }

  // Functions and classes.

  arrow(depth) {
    const params = this.one(
      () => this.name(),
      () => `(${this.params(depth - 1)})`,
      () => `(${this.params(depth - 1)})`
    );
    const body = this.one(
      () => this.value(depth - 1),
      () => this.block(depth - 1)
    );
    return `${this.maybe(0.3, 'async ')}${params}${this.maybe(0.03, '\n')} => ${body}`;
  }
  fn(depth, name) {
    return `${this.maybe(0.2, 'async ')}function${this.maybe(0.25, '*')} ${name}(${this.params(depth - 1)}) ${this.body(depth - 1)}`;
  }
  method(depth) {
    const [key, body] = [this.key(depth), this.body(depth - 1)];
    return this.one(
      () =>
        `${this.maybe(0.2, 'async ')}${this.maybe(0.2, '*')}${key}(${this.params(depth - 1)}) ${body}`,
      () => `get ${key}() ${body}`,
      () => `set ${key}(${this.part(depth - 1)}) ${body}`
    );
  }
  classOf(depth, name) {
    const inner = depth - 1;
    const member = () =>
      this.one(
        () => this.maybe(0.2, 'static ') + this.method(inner),
        () =>
          `${this.maybe(0.2, 'static ')}${this.one('#a', '#b', this.key(inner))}${this.maybe(0.5, () => ` = ${this.value(inner)}`)};`,
        () =>
          `constructor(${this.params(inner)}) { ${this.maybe(0.5, 'super();')} }`,
        () => `static { ${this.statement(inner)} }`,
        () => `${this.one('#a', '#b')}() ${this.body(inner)}`,
        () => 'get #c() { return this.#a }',
        ';'
      );
    return `class ${name}${this.maybe(0.3, () => ` extends ${this.unit(inner)}`)} { ${this.list(3, member, ' ')} }`;
  }

  // Statements.

  block(depth) {
    return `{ ${this.list(2, () => this.statement(depth - 1), this.one(' ', '\n'))} }`;
  }
  body(depth) {
    return this.block(depth).replace(
      '{',
      () => `{${this.maybe(0.05, ' "use strict";')}`
    );
  }
  declaration(depth) {
    const item = () =>
      this.target(depth) +
      this.maybe(0.85, () => ` = ${this.value(depth - 1)}`);
    return `${this.one('let', 'const', 'var')} ${item()}${this.maybe(0.3, () => `, ${item()}`)}`;
  }
  statement(depth) {
    if (depth <= 0)
      return this.one(
        'a;',
        'return;',
        'break;',
        ';',
        'x()\n',
        '{}',
        'debugger;'
      );
    const inner = depth - 1;
    const value = () => this.value(inner);
    const body = () => this.statement(inner);
    const end = this.one(';', ';', ';', '\n', '');
    const kind = () => this.one('let ', 'const ', 'var ', '');
    return this.one(
      () => this.value(depth) + end,
      () => this.value(depth) + end,
      () => this.declaration(depth) + end,
      () => this.declaration(depth) + end,
      () => this.block(depth),
      () =>
        `if (${value()}) ${body()}${this.maybe(0.4, () => ` else ${body()}`)}`,
      () =>
        `for (${this.one('', value, () => this.declaration(inner))}; ${value()}; ${value()}) ${body()}`,
      () =>
        `for (${kind()}${this.target(inner)} ${this.one('of', 'in')} ${value()}) ${body()}`,
      () =>
        `for await (${kind()}${this.target(inner)} of ${value()}) ${body()}`,
      () => `while (${value()}) ${body()}`,
      () => `do ${body()} while (${value()})${end}`,
      () => this.attempt(inner),
      () =>
        `switch (${value()}) { ${this.list(3, () => `${this.one('default', () => `case ${value()}`)}: ${body()}`, ' ')} }`,
      () => `${this.name()}: ${body()}`,
      () => `${this.one('return', 'throw')} ${value()}${end}`,
      () =>
        this.one('break', 'continue') +
        this.maybe(0.3, () => ` ${this.name()}`) +
        end,
      () => this.fn(depth, this.name()),
      () => this.classOf(depth, this.name()),
      () => `with (${value()}) ${body()}`,
      () => (this.module ? this.link(inner) + end : ';')
    );
  }
  attempt(depth) {
    const handler = () =>
      ` catch ${this.maybe(0.7, () => `(${this.target(depth)}) `)}${this.block(depth)}`;
    return `try ${this.block(depth)}${this.maybe(0.8, handler)}${this.maybe(0.4, () => ` finally ${this.block(depth)}`)}`;
  }
  /** An import or an export. */
  link(depth) {
    const [a, b] = [this.name(), this.name()];
    return this.one(
      `import ${a} from "a"`,
      `import * as ${a} from "a"`,
      `import ${a}, { ${b}, x as y, "a" as c } from "a"`,
      () => `export ${this.declaration(depth)}`,
      () => `export ${this.fn(depth, a)}`,
      () => `export ${this.classOf(depth, a)}`,
      () =>
        `export default ${this.one(
          () => this.value(depth),
          () => this.fn(depth, ''),
          () => this.classOf(depth, '')
        )}`,
      `export { ${a} as ${b} }`,
      `export { ${a} } from "a"`,
      'export * from "a"',
      `export * as ${a} from "a"`
    );
  }
  program(depth) {
    return (
      this.list(3, () => this.statement(depth), this.one('\n', ' ')) ||
      this.statement(depth)
    );
  }
}

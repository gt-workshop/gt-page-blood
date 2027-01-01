// Random programs that run. Each one ends, and writes down what happens in it, so that two engines do the same if they
// write the same.

/** What writes down any value. */
export const SHOW = String.raw`const show = (v, depth = 0) => {
  if (typeof v === 'string') return JSON.stringify(v);
  if (typeof v === 'bigint') return v + 'n';
  if (typeof v === 'function') return 'function ' + String(Object.getOwnPropertyDescriptor(v, 'name')?.value);
  if (typeof v !== 'object' || v === null) return Object.is(v, -0) ? '-0' : String(v);
  if (depth > 2) return '...';
  if (v instanceof Error) return v.name + ': ' + v.message;
  if (Array.isArray(v))
    return '[' + Array.from({ length: Math.min(v.length, 15) }, (_, i) => i in v ? show(v[i], depth + 1) : 'nothing').join() + ']' + v.length;
  return '{' + Reflect.ownKeys(v).slice(0, 15).map((key) => {
    const p = Object.getOwnPropertyDescriptor(v, key);
    const marks = (p.writable ? '' : '!') + (p.enumerable ? '' : '~') + (p.configurable ? '' : '^');
    return String(key) + marks + ':' + (p.get || p.set ? 'computed' : show(p.value, depth + 1));
  }).join() + '}';
};`;
/**
 * What every program begins with: `log` writes down, and `tick` stops a program that goes on for too long. With more fuel, some
 * would nest more calls of library functions than our machine can.
 */
const START = String.raw`const out = [];
let fuel = 60;
const tick = () => { if (--fuel < 0) throw RangeError('no fuel') };
${SHOW}
const log = (...all) => {
  let text = '';
  try { text = all.map((v) => show(v)).join(' ') } catch (e) { text = 'not shown: ' + show(e) }
  if (out.length < 400) out.push(text);
  return all.at(-1);
};
const cut = (v) => typeof v === 'string' ? v.slice(0, 40) : Array.isArray(v) ? v.slice(0, 12) : v;
const noisy = (name, v) => ({
  valueOf() { tick(); log(name + '.valueOf'); return v },
  toString() { tick(); log(name + '.toString'); return String(v) },
});
const steps = (name, ...all) => ({
  [Symbol.iterator]() {
    log(name + ' starts');
    let i = 0;
    return {
      next(v) { tick(); log(name + '.next', v); return { value: all[i++], done: i > all.length } },
      return(v) { log(name + '.return', v); return { value: v, done: true } },
    };
  },
});
const watched = (name, o) => new Proxy(o, {
  get(t, k, r) { log(name + ' get', k); return Reflect.get(t, k, r) },
  set(t, k, v, r) { log(name + ' set', k, v); return Reflect.set(t, k, v, r) },
  has(t, k) { log(name + ' has', k); return Reflect.has(t, k) },
  deleteProperty(t, k) { log(name + ' delete', k); return Reflect.deleteProperty(t, k) },
  ownKeys(t) { log(name + ' keys'); return Reflect.ownKeys(t) },
  defineProperty(t, k, p) { log(name + ' define', k, p); return Reflect.defineProperty(t, k, p) },
});
const tag = (texts, ...values) => log(texts.raw.join('|'), texts.length, ...values);
`;

const TYPES = ['number', 'string', 'boolean', 'list', 'object', 'function'];
const LEXICAL = ['a', 'b', 'c', 'd', 'e'];
const VARS = ['u', 'v', 'w'];
const FUNCTIONS = ['f', 'g', 'h'];
const CLASSES = ['A', 'B', 'C'];
const KEYS = ['n', 's', 'k', 'f', '0', '1', 'length'];
/** Something of which a part can be taken, or that can be called. */
const held = (text) =>
  /^[-!\d.]|^(function|class|typeof|delete)\b|(\+\+|--)$/.test(text)
    ? `(${text})`
    : text;
/** The same for something that gets a value or a template: no `?.` can be before that. */
const closed = (text) => (text.includes('?.') ? `(${text})` : held(text));

/** Where a program is: what can be written there. */
const OUTSIDE = {
  labels: [],
  isLoop: false,
  isSwitch: false,
  isFunction: false,
  isGenerator: false,
  hasArguments: false,
  hasSuper: false,
  privates: [],
};

export class Stories {
  constructor(chance) {
    this.chance = chance;
  }
  one(...ways) {
    const way = this.chance.pick(ways);
    return typeof way === 'function' ? way() : way;
  }
  maybe(share, write) {
    if (!this.chance.is(share)) return '';
    return typeof write === 'function' ? write() : write;
  }
  some(most, write, between = ', ') {
    const count = this.chance.below(most + 1);
    return Array.from({ length: count }, write).join(between);
  }

  program() {
    this.scopes = [];
    this.place = OUTSIDE;
    this.count = 0;
    // Names outside of every function are kept in another way than those of one.
    const isOutside = this.chance.is(0.5);
    const text = this.scoped(() => {
      const first = ['number', 'string', 'list', 'object', 'function'].map(
        (type, i) => {
          const name = 'pqrst'[i];
          const value = this.value(type, 2);
          this.declare(name, type, 'let');
          return `let ${name} = ${this.simple(type)};\ntry { ${name} = ${value} } catch (e) { log(e) }`;
        }
      );
      const body = this.statements(4 + this.chance.below(8), 3, true);
      const all = [...this.scopes[0].names.keys()].map(
        (name) => `try { log('${name}', ${name}) } catch (e) { log(e) }`
      );
      return [...first, body, ...all].join('\n');
    });
    const told = isOutside
      ? text
      : `const story = () => {\n${text}\n};\ntry { story() } catch (e) { log('ends', e) }`;
    return `${START}${told}\nout.join('\\n')`;
  }

  // Names.

  scoped(write, isFunction = false) {
    this.scopes.push({ names: new Map(), isFunction });
    const text = write();
    this.scopes.pop();
    return text;
  }
  /** Writes something at another place. */
  at(place, write) {
    const was = this.place;
    this.place = { ...was, ...place };
    const text = write();
    this.place = was;
    return text;
  }
  declare(name, type, kind) {
    this.scopes.at(-1).names.set(name, { type, kind, isReady: true });
  }
  /** A new name for the scope, or none when all are taken. */
  fresh(names) {
    const { names: taken } = this.scopes.at(-1);
    const free = names.filter((name) => !taken.has(name));
    return free.length ? this.chance.pick(free) : undefined;
  }
  /** The name of a variable that has about this type. */
  find(type, { changes = false, isRare = false } = {}) {
    const seen = new Map();
    for (const { names } of this.scopes.toReversed())
      for (const [name, variable] of names)
        if (!seen.has(name)) seen.set(name, variable);
    const fitting = [...seen].filter(
      ([, v]) =>
        (type === 'any' || v.type === type) &&
        (!changes || v.kind !== 'const') &&
        (v.isReady || isRare)
    );
    if (fitting.length) return this.chance.pick(fitting)[0];
  }

  // Values.

  value(type = 'any', depth = 2) {
    if (type === 'any' || this.chance.is(0.04))
      type = this.chance.pick([...TYPES, 'odd']);
    const name = this.find(type, { isRare: this.chance.is(0.1) });
    if (name && this.chance.is(depth > 0 ? 0.3 : 0.7)) return name;
    if (depth <= 0) return this.simple(type);
    if (this.place.isGenerator && this.chance.is(0.06))
      return this.one(
        () => `(yield ${this.value('any', depth - 1)})`,
        '(yield)',
        () => `(yield* ${this.iterable(depth - 1)})`
      );
    return this[type](depth - 1);
  }
  simple(type) {
    return this.one(
      ...{
        number: [
          '0',
          '1',
          '2',
          '3',
          '-1',
          '0.5',
          '7',
          '100',
          '(2 ** 31)',
          'NaN',
        ],
        string: ["'ab'", "'x'", "'7'", "''", "'n'", "'length'", "'a b c'"],
        boolean: ['true', 'false'],
        list: ['[]', '[1, 2, 3]', "['a', 'b']", '[[1, 2], [3]]', '[1, , 3]'],
        object: ['{}', "{ n: 1, s: 'x' }", '{ n: 2, k: { n: 3 } }', '{ 1: 2 }'],
        function: ['((x) => x)', '(() => 1)', '((x, y) => [y, x])', 'String'],
        odd: ['undefined', 'null', "Symbol('y')", '5n', '/a/g', '(void 0)'],
      }[type].map((text) => (text.startsWith('{') ? `(${text})` : text))
    );
  }
  number(d) {
    const n = () => this.value('number', d);
    const list = () => this.value('list', d);
    const change = this.find('number', { changes: true });
    const object = () => this.target(d);
    return this.one(
      () => `(${n()} ${this.one('+', '-', '*', '/', '%')} ${n()})`,
      () => `(${n()} ${this.one('&', '|', '^', '<<', '>>', '>>>')} ${n()})`,
      () => `(${this.value('any', d)} ${this.one('+', '-', '*')} ${n()})`,
      () => `((${n()}) ** 2)`,
      () => `(${this.one('-', '~', '+', '- -')} ${this.value('any', d)})`,
      () => (change ? this.one(`${change}++`, `--${change}`) : n()),
      () =>
        change
          ? `(${change} ${this.one('=', '+=', '-=', '*=', '|=', '||=', '&&=', '??=')} ${n()})`
          : n(),
      () => `${object()}${this.one('++', '--')}`,
      () => `(${this.one('++', '--')}${object()})`,
      () => `(${object()} ${this.one('=', '+=', '??=', '||=')} ${n()})`,
      () => `${held(list())}.length`,
      () => `${held(list())}.push(${this.value('any', d)})`,
      () => `${held(list())}.indexOf(${this.value('any', d)})`,
      () => `${held(list())}.reduce((x, y) => x + y, ${n()})`,
      () => `Math.max(${n()}, ...${list()})`,
      () => `Number(${this.value('any', d)})`,
      () => `${held(this.value('string', d))}.length`,
      () => `(${this.value('boolean', d)} ? ${n()} : ${n()})`,
      () => `(${n()} ${this.one('||', '&&', '??', ',')} ${n()})`,
      () => `log(${n()})`,
      () => (this.place.hasArguments ? 'arguments.length' : n())
    );
  }
  string(d) {
    const s = () => this.value('string', d);
    const any = () => this.value('any', d);
    const change = this.find('string', { changes: true });
    return this.one(
      () => `\`${this.one('', 'a')}\${${any()}}-\${${s()}}\``,
      () => `(${s()} + ${any()})`,
      () => `typeof ${any()}`,
      () => `String(${any()})`,
      () => `${held(s())}.slice(${this.value('number', d)})`,
      () => `${held(s())}.replace(/[a-m]/g, ${this.value('function', d)})`,
      () => `${held(this.value('list', d))}.join(${s()})`,
      () => `${this.one(...KEYS.map((key) => `'${key}'`))}`,
      () => `${held(this.value('function', d))}.name`,
      () => `Object.keys(${this.value('object', d)}).join()`,
      () => `JSON.stringify(${any()})`,
      () => `(${this.value('boolean', d)} ? ${s()} : ${s()})`,
      () => (change ? `(${change} = cut(${s()}))` : s()),
      () => (change ? `(${change} += cut(${any()}))` : s()),
      () => `log(${s()})`,
      () => `tag\`${this.one('', String.raw`\n`)}\${${any()}}b\``
    );
  }
  boolean(d) {
    const any = () => this.value('any', d);
    const signs = ['===', '!==', '==', '!=', '<', '>', '<=', '>='];
    return this.one(
      () => `(${any()} ${this.one(...signs)} ${any()})`,
      () =>
        `(${this.value('number', d)} ${this.one(...signs)} ${this.value('number', d)})`,
      () => `!${any()}`,
      () => `(${this.value('boolean', d)} ${this.one('&&', '||')} ${any()})`,
      () => `(${this.value('string', d)} in ${this.value('object', d)})`,
      () => `(${any()} instanceof ${this.one('Object', 'Array', 'Function')})`,
      () => `Array.isArray(${any()})`,
      () => `delete ${this.at({ privates: [] }, () => this.target(d))}`,
      () =>
        `(${held(this.value('object', d))}?.${this.one('n', 'k', 'f')} === ${any()})`,
      () =>
        this.place.privates.length
          ? `(${this.chance.pick(this.place.privates)} in ${this.value('object', d)})`
          : 'true'
    );
  }
  list(d) {
    const list = () => this.value('list', d);
    const change = this.find('list', { changes: true });
    return this.one(
      () => `[${this.parts(d)}]`,
      () => `[${this.parts(d)}]`,
      () => `${held(list())}.map(${this.value('function', d)})`,
      () => `${held(list())}.filter(${this.value('function', d)})`,
      () => `${held(list())}.slice(${this.value('number', d)})`,
      () => `${held(list())}.concat(${this.value('any', d)})`,
      () => `${held(list())}.toSorted()`,
      () =>
        `${held(list())}.splice(${this.one('0', '1', '-1')}, 1, ${this.parts(d)})`,
      () => `[...${this.iterable(d)}]`,
      () => `Array.from(${this.iterable(d)}, ${this.value('function', d)})`,
      () =>
        `Object.${this.one('keys', 'values', 'entries')}(${this.target(d)})`,
      () =>
        `${held(this.value('string', d))}.split(${this.one("''", "'a'", '/b/')})`,
      () => (change ? `(${change} = cut(${list()}))` : list()),
      () => (this.place.hasArguments ? '[...arguments]' : list()),
      () => `log(${list()})`
    );
  }
  /** The parts of a list, or the arguments of a call. */
  parts(d) {
    return this.some(3, () =>
      this.chance.is(0.15) ? `...${this.iterable(d)}` : this.value('any', d)
    );
  }
  iterable(d) {
    return this.one(
      () => this.value('list', d),
      () => this.value('list', d),
      () => this.value('string', d),
      () =>
        `steps('${this.label()}'${this.maybe(0.9, () => `, ${this.parts(d)}`)})`,
      () => `new Set(${this.value('list', d)})`,
      () => `new Map(Object.entries(${this.value('object', d)}))`,
      () => `${held(this.value('list', d))}.entries()`,
      () => `(${this.generator(d)})(${this.parts(d)})`
    );
  }
  object(d) {
    return this.one(
      () => this.literal(d),
      () => this.literal(d),
      () => this.literal(d),
      () => `new (${this.class(d)})(${this.parts(d)})`,
      () => this.made(d),
      () => `Object.create(${this.value('object', d)})`,
      () =>
        `Object.assign(${this.value('object', d)}, ${this.value('any', d)})`,
      () => `Object.${this.one('freeze', 'seal')}(${this.value('object', d)})`,
      () => `noisy('${this.label()}', ${this.value('any', d)})`,
      () => `watched('${this.label()}', ${this.value('object', d)})`,
      () => `new Error(${this.value('string', d)})`,
      () => `log(${this.value('object', d)})`
    );
  }
  /** `new` with a class that there is. */
  made(d) {
    const name = this.find('class');
    return name ? `new ${name}(${this.parts(d)})` : this.literal(d);
  }
  literal(d) {
    const key = () =>
      this.chance.is(0.2)
        ? `[${this.value('string', d)}]`
        : this.chance.pick(KEYS);
    const method = (kind, write) => this.method(kind, write, d);
    // Only one of them is allowed.
    let hasProto = false;
    return `({ ${this.some(4, () =>
      this.one(
        () => `${key()}: ${this.value('any', d)}`,
        () => `${key()}: ${this.value('number', d)}`,
        () => this.find('any') ?? 'n: 1',
        () => `...${this.value('any', d)}`,
        () => `${key()}${method({}, () => this.params(d))}`,
        () => `*${key()}${method({ isGenerator: true }, () => this.params(d))}`,
        () => `get ${key()}${method({}, () => '')}`,
        () =>
          `set ${key()}${method({}, () => this.pattern(LEXICAL, 'let', 1))}`,
        () => {
          if (hasProto) return `k: ${this.value('any', d)}`;
          hasProto = true;
          return `__proto__: ${this.value('object', d)}`;
        }
      )
    )} })`;
  }
  /** What a property of something is, which can be written, too. */
  target(d) {
    const key = this.one(
      ...KEYS.slice(0, 4).map((name) => `.${name}`),
      () => `[${this.value('any', d)}]`,
      () => `[${this.value('number', d)}]`
    );
    return this.one(
      () => closed(this.value('object', d)) + key,
      () => closed(this.value('object', d)) + key,
      () => closed(this.value('list', d)) + key,
      () =>
        this.place.hasSuper
          ? `super${key}`
          : closed(this.value('object', d)) + key,
      () =>
        this.place.privates.length
          ? `this.${this.chance.pick(this.place.privates)}`
          : `this${key}`
    );
  }
  odd(d) {
    return this.one(
      () => this.simple('odd'),
      () => this.simple('odd'),
      () => `this`,
      () => `${held(this.value('object', d))}?.${this.one('n', 'f', 'k')}`,
      () => `${held(this.value('any', d))}?.[${this.value('any', d)}]`,
      () =>
        `${held(this.value('any', d))}?.${this.one('n', 'k')}.${this.one('n', 'f', 'k')}`,
      () => `${held(this.value('object', d))}.f?.(${this.parts(d)})`,
      () => this.target(d),
      () => `${held(this.value('list', d))}[${this.value('number', d)}]`,
      () =>
        `${held(this.value('list', d))}.${this.one('at', 'find', 'pop', 'shift')}(${this.value('any', d)})`,
      () => this.call(d),
      () => this.call(d),
      () => `log(${this.value('any', d)})`,
      () => (this.place.isFunction ? 'new.target' : 'undefined'),
      () => `(${this.assignment(d)})`
    );
  }
  call(d) {
    const f = this.value('function', d);
    return this.one(
      () => `${held(f)}(${this.parts(d)})`,
      () => `${held(f)}(${this.parts(d)})`,
      () => `${held(f)}.call(${this.value('any', d)}, ${this.parts(d)})`,
      () =>
        `${held(f)}.apply(${this.value('any', d)}, ${this.value('list', d)})`,
      () => `${closed(f)}\`\${${this.value('any', d)}}\``,
      () =>
        this.place.hasSuper
          ? `super.f(${this.parts(d)})`
          : `${held(this.value('object', d))}.f(${this.parts(d)})`
    );
  }
  function(d) {
    const name = this.chance.pick(FUNCTIONS);
    return this.one(
      () => this.arrow(d),
      () => this.arrow(d),
      () => this.arrow(d),
      () => `(function ${this.method({}, () => this.params(d), d)})`,
      () => {
        // Its own name, which can't be changed
        this.scopes.push({ names: new Map(), isFunction: false });
        this.declare(name, 'function', 'const');
        const text = `function ${name}${this.method({}, () => this.params(d), d)}`;
        this.scopes.pop();
        return `(${text})`;
      },
      () => `${held(this.value('function', d))}.bind(${this.parts(d)})`,
      () => `(${this.class(d)})`,
      () => `(${this.generator(d)})`
    );
  }
  /** A function with \`=>\`, which has the \`this\` of where it is. */
  arrow(d) {
    return this.at(
      {
        labels: [],
        isLoop: false,
        isSwitch: false,
        isGenerator: false,
        isFunction: this.place.isFunction,
      },
      () =>
        this.scoped(() => {
          const params = this.params(d);
          const isShort = this.chance.is(0.6);
          return `((${params}) => ${
            isShort
              ? this.value('any', d)
              : this.at({ returns: true }, () => this.body(d))
          })`;
        }, true)
    );
  }
  /** The parameters and the body of any other function. */
  method(place, write, d, first) {
    const inside = {
      ...{ labels: [], isLoop: false, isSwitch: false, isFunction: true },
      ...{ isGenerator: false, hasArguments: true, hasSuper: false },
      ...{ returns: true },
      ...place,
    };
    return this.at(inside, () =>
      this.scoped(() => {
        // Parameters can't have `yield` in them.
        const params = this.at({ isGenerator: false }, write);
        return `(${params}) ${this.body(d, first)}`;
      }, true)
    );
  }
  generator(d) {
    return `function* ${this.method({ isGenerator: true }, () => this.params(d), d)}`;
  }
  params(d) {
    const all = this.some(3, () =>
      this.pattern(LEXICAL, 'let', Math.min(d, 1))
    );
    const rest = this.maybe(0.15, () => {
      const name = this.fresh(LEXICAL);
      if (!name) return '';
      this.declare(name, 'list', 'let');
      return `...${name}`;
    });
    return [all, rest].filter(Boolean).join(', ');
  }
  body(d, first = '') {
    const statements = this.statements(3, Math.min(d, 2));
    const end = this.maybe(0.7, () => `return ${this.value('any', d)};`);
    return `{ tick(); ${first} ${statements} ${end} }`;
  }

  // Patterns.

  /** What a declaration or a parameter names: a name, or the parts of a list or an object, with values to use instead. */
  pattern(names, kind, depth, type = this.chance.pick(TYPES)) {
    if (depth > 0 && this.chance.is(0.2)) {
      const part = () => this.pattern(names, kind, depth - 1);
      const inner = this.chance.is(0.5)
        ? `[${this.some(3, () => this.maybe(0.9, part))}${this.maybe(
            0.2,
            () => {
              const name = this.named(names, kind, 'list');
              return name ? `, ...${name}` : '';
            }
          )}]`
        : `{ ${this.some(3, () => `${this.one(...KEYS, () => `[${this.value('string', 0)}]`)}: ${part()}`)} }`;
      // Without a value the pattern can't take anything apart.
      return `${inner} = ${this.value(inner.startsWith('[') ? 'list' : 'object', 1)}`;
    }
    const before = this.maybe(0.25, () => ` = ${this.value(type, 1)}`);
    return (this.named(names, kind, type) ?? '[]') + before;
  }
  named(names, kind, type) {
    const name = this.fresh(names);
    if (name) this.declare(name, type, kind);
    return name;
  }
  assignment(d) {
    return this.one(
      () =>
        `${this.target(d)} ${this.one('=', '+=', '??=', '&&=')} ${this.value('any', d)}`,
      () => `[${this.some(3, () => this.changed(d))}] = ${this.iterable(d)}`,
      () =>
        `{ ${this.some(3, () => `${this.chance.pick(KEYS)}: ${this.changed(d)}`)} } = ${this.value('object', d)}`,
      () => `[${this.changed(d)}, ...${this.target(d)}] = ${this.iterable(d)}`,
      () => {
        const type = this.chance.pick(TYPES);
        const name = this.find(type, { changes: true });
        return `${name ?? this.target(d)} = ${this.value(type, d)}`;
      }
    );
  }
  /** Something that gets a value, with one to use instead. */
  changed(d) {
    const name = this.find('any', { changes: true });
    const place = name && this.chance.is(0.6) ? name : this.target(d);
    return place + this.maybe(0.3, () => ` = ${this.value('any', d)}`);
  }

  // Classes.

  class(d, name = '') {
    const privates = ['#n', '#f'].filter(() => this.chance.is(0.3));
    const base = this.find('class');
    const from = this.one(
      ...[
        '',
        '',
        '',
        'Array',
        'Object',
        () => `(${this.value('function', 0)})`,
      ],
      () => base ?? '',
      () => base ?? ''
    );
    const inside = {
      ...{ labels: [], isLoop: false, isSwitch: false, isFunction: true },
      ...{ isGenerator: false, hasArguments: false, hasSuper: true },
      privates: [...this.place.privates, ...privates],
    };
    const key = () =>
      this.chance.is(0.15)
        ? `[${this.value('string', d)}]`
        : this.chance.pick(KEYS);
    const member = (place, write, first) =>
      this.method({ ...inside, hasArguments: true, ...place }, write, d, first);
    const value = () =>
      this.at(inside, () => this.scoped(() => this.value('any', d), true));
    const write = () => [
      ...privates.map((own) =>
        own === '#f'
          ? `${own}${member({}, () => this.params(d))}`
          : `${own} = ${value()};`
      ),
      this.maybe(0.5, () => this.maker(d, from !== '', member)),
      this.some(
        4,
        () =>
          this.maybe(0.25, 'static ') +
          this.one(
            () => `${key()} = ${value()};`,
            () => `${key()}${member({}, () => this.params(d))}`,
            () =>
              `*${key()}${member({ isGenerator: true }, () => this.params(d))}`,
            () => `get ${key()}${member({}, () => '')}`,
            () =>
              `set ${key()}${member({}, () => this.pattern(LEXICAL, 'let', 1))}`
          ),
        '\n'
      ),
      this.maybe(
        0.15,
        () =>
          `static { ${this.at({ ...inside, returns: false }, () => this.scoped(() => this.statements(2, 1), true))} }`
      ),
    ];
    const text = write().filter(Boolean).join('\n');
    return `class ${name}${from && ` extends ${from}`} {\n${text}\n}`;
  }
  /** A constructor. One of a class with a base has to call that's before it uses \`this\`, and mostly does. */
  maker(d, hasBase, member) {
    const call = hasBase && this.chance.is(0.9) ? 'super(...arguments);' : '';
    return `constructor${member({}, () => this.params(d), call)}`;
  }

  // Statements.

  label() {
    return `s${this.count++}`;
  }
  statements(most, depth, isOutside = false) {
    const count = isOutside ? most : this.chance.below(most + 1);
    const all = [];
    for (let i = 0; i < count; i++) {
      const text = this.statement(depth);
      all.push(
        isOutside &&
          this.chance.is(0.8) &&
          !/^(let|const|class|function)/.test(text)
          ? `try { ${text} } catch (e) { log(e) }`
          : text
      );
    }
    return all.join('\n');
  }
  block(depth, write = () => this.statements(3, depth)) {
    return this.scoped(() => `{ ${write()} }`);
  }
  statement(depth) {
    const d = Math.min(depth, 2);
    const logged = () => `log(${this.value('any', d)})`;
    const simple = [
      () => this.declaration(d),
      () => this.declaration(d),
      () => `log(${this.value('any', d)}, ${this.value('any', d)});`,
      () => `${logged()};`,
      // Nobody wants these values, but what happens on the way has to happen.
      () =>
        `;(${this.value('any', d)} ${this.one('??', '||', '&&', ',')} ${logged()});`,
      () => `;(${this.value('boolean', d)} ? ${logged()} : ${logged()});`,
      () =>
        `;${this.assignment(d).replace(/^(\{|function|class)[^]*$/, '($&)')};`,
      () => `;${held(this.call(d))};`,
      () => this.leaving(d),
    ];
    if (depth <= 0) return this.one(...simple);
    return this.one(
      ...simple,
      () => this.if(depth - 1),
      () => this.loop(depth - 1),
      () => this.loop(depth - 1),
      () => this.loop(depth - 1),
      () => this.switch(depth - 1),
      () => this.try(depth - 1),
      () => this.try(depth - 1),
      () => this.block(depth - 1),
      () => this.functionNamed(d),
      () => this.classNamed(d),
      () => this.played(d)
    );
  }
  declaration(d) {
    const kind = this.one('let', 'const', 'var');
    const names = kind === 'var' ? VARS : LEXICAL;
    const type = this.chance.pick(TYPES);
    if (kind === 'var' && this.chance.is(0.3)) {
      const name = this.chance.pick(VARS);
      return `var ${name}${this.maybe(0.6, () => ` = ${this.value(type, d)}`)};`;
    }
    if (this.chance.is(0.25)) {
      const isList = this.chance.is(0.5);
      const from = isList ? this.iterable(d) : this.value('object', d);
      const parts = this.some(3, () =>
        isList
          ? this.pattern(names, kind, 1)
          : `${this.chance.pick(KEYS)}: ${this.pattern(names, kind, 1)}`
      );
      return `${kind} ${isList ? `[${parts}]` : `{ ${parts} }`} = ${from};`;
    }
    const value = this.value(type, d);
    const name = this.fresh(names);
    if (!name) return ';';
    this.declare(name, type, kind);
    return `${kind} ${name} = ${value};`;
  }
  if(depth) {
    const test = this.value('boolean', 1);
    return `if (${test}) ${this.block(depth)}${this.maybe(0.5, () => ` else ${this.block(depth)}`)}`;
  }
  /** A loop, sometimes with a name. It ends by itself after a few rounds. */
  loop(depth) {
    const name = this.chance.is(0.4) ? this.label() : undefined;
    const inside = {
      isLoop: true,
      isSwitch: false,
      labels: name
        ? [...this.place.labels, { name, isLoop: true }]
        : this.place.labels,
    };
    const body = (own = '') =>
      this.at(inside, () =>
        this.block(depth, () => `tick(); ${own}${this.statements(3, depth)}`)
      );
    const text = this.one(
      () =>
        this.scoped(() => {
          const kind = this.one('let', 'let', 'var');
          const i = this.fresh(kind === 'var' ? VARS : LEXICAL) ?? 'a';
          this.declare(i, 'number', kind);
          const rounds = `rounds${this.count++}`;
          return `for (${kind} ${i} = 0, ${rounds} = 0; ${i} < 3 && ${rounds}++ < 4; ${this.one(`${i}++`, `${i} += 1`, () => `p = () => ${i}, ${i}++`)}) ${body()}`;
        }),
      () => this.walk(body),
      () => this.walk(body),
      () => {
        const from = this.value(this.one('object', 'list', 'any'), 1);
        return this.scoped(
          () => `for (${this.each('string')} in ${from}) ${body()}`
        );
      },
      () => {
        const rounds = `rounds${this.count++}`;
        return `var ${rounds} = 0; ${name ? `${name}: ` : ''}while (${rounds}++ < 3 && ${this.value('boolean', 1)}) ${body()}`;
      },
      () => {
        const rounds = `rounds${this.count++}`;
        return `var ${rounds} = 0; ${name ? `${name}: ` : ''}do ${body()} while (${rounds}++ < 2)`;
      }
    );
    return name && !text.startsWith('var ') ? `${name}: ${text}` : text;
  }
  walk(body) {
    // With `yield` in there, the original makes mistakes.
    const from = this.at({ isGenerator: false }, () => this.iterable(1));
    return this.scoped(() => `for (${this.each()} of ${from}) ${body()}`);
  }
  /** What gets each part of something. */
  each(type) {
    if (this.chance.is(0.15)) return this.target(1);
    const kind = this.one('let', 'const', 'const', 'var');
    const names = kind === 'var' ? VARS : LEXICAL;
    if (this.chance.is(0.2))
      return `${kind} [${this.pattern(names, kind, 0)}, ${this.pattern(names, kind, 0)}]`;
    return `${kind} ${this.named(names, kind, type ?? this.chance.pick(TYPES)) ?? '[]'}`;
  }
  switch(depth) {
    const cases = [
      ...Array.from({ length: 1 + this.chance.below(3) }, () => 'case'),
      ...(this.chance.is(0.6) ? ['default'] : []),
    ].sort(() => this.chance.below(3) - 1);
    const of = this.value(this.one('number', 'string'), 1);
    return this.at({ isSwitch: true }, () =>
      this.scoped(
        () =>
          `switch (${of}) { ${cases
            .map(
              (kind) =>
                `${kind === 'case' ? `case ${this.value('number', 1)}` : kind}: ${this.statements(2, depth)} ${this.maybe(0.4, 'break;')}`
            )
            .join('\n')} }`
      )
    );
  }
  try(depth) {
    const body = this.block(depth, () =>
      [
        this.statements(2, depth),
        this.maybe(0.4, () => `throw ${this.value('any', 1)};`),
      ].join(' ')
    );
    // The original forgets `finally` when it can't take an error apart.
    const caught = (isLast) =>
      this.scoped(() => {
        const what = this.one(
          '',
          () => `(${this.named(LEXICAL, 'let', 'object')})`,
          ...(isLast
            ? [() => `({ message: ${this.named(LEXICAL, 'let', 'string')} })`]
            : [])
        );
        return ` catch ${what} { ${this.statements(3, depth)} }`;
      });
    const last = () => ` finally ${this.block(depth)}`;
    return (
      `try ${body}` +
      this.one(
        () => caught(true),
        () => caught(true),
        last,
        () => caught(false) + last()
      )
    );
  }
  functionNamed(d) {
    const name = this.fresh(FUNCTIONS);
    if (!name) return ';';
    this.declare(name, 'function', 'let');
    const isGenerator = this.chance.is(0.25);
    return `function${isGenerator ? '*' : ''} ${name}${this.method({ isGenerator }, () => this.params(d), d)}`;
  }
  classNamed(d) {
    const name = this.fresh(CLASSES);
    if (!name) return ';';
    const text = this.class(d, name);
    this.declare(name, 'class', 'let');
    return text;
  }
  /** A generator that is asked from outside. */
  played(d) {
    const asks = Array.from({ length: 1 + this.chance.below(4) }, () =>
      this.one(
        () => `next(${this.value('any', 1)})`,
        () => `next(${this.value('any', 1)})`,
        () => `next()`,
        () => `return(${this.value('any', 1)})`,
        () => `throw(${this.value('any', 1)})`
      )
    );
    const it = `it${this.count++}`;
    return `{ const ${it} = (${this.generator(d)})(${this.parts(1)}); ${asks
      .map((ask) => `try { log(${it}.${ask}) } catch (e) { log('out', e) }`)
      .join(' ')} }`;
  }
  /** What leaves a loop or a function, if there is one. */
  leaving(d) {
    const { labels, isLoop, isSwitch, returns } = this.place;
    const ways = [];
    if (isLoop || isSwitch) ways.push('break');
    if (isLoop) ways.push('continue');
    for (const { name } of labels)
      ways.push(`break ${name}`, `continue ${name}`);
    if (returns) ways.push(`return ${this.value('any', d)}`);
    ways.push(`throw ${this.value('any', d)}`);
    return `if (${this.value('boolean', d)}) ${this.chance.pick(ways)};`;
  }
}

// Packs a TextMate grammar into the file that `file.blood` reads.
//
// A file holds the patterns and the names of a grammar, each of them once, and its rules as numbers. Each `#name` in
// the grammar became the number of the rule that vscode-textmate finds for it, and all that isn't used is gone.
//
//   patterns   regular expressions. Those of `end` and `while` still have references to the groups of `begin`.
//   names      scopes, as in `name` and `contentName`. The first one is empty and means that there is none.
//   outside    what rules include that isn't in the grammar: `source.css`, `source.css#value` or `$base`, and the
//              `#name`s that don't exist.
//   selectors  where rules are injected into the grammar.
//   entries    the names of rules that other grammars include.
//   numbers    all else, in this order:
//                for each pattern a list of the groups whose places are needed
//                the rules, as a list of their sizes and then each of them, where the first one is the grammar itself
//                for each selector and each entry its rule
//
// A rule begins with its kind:
//
//   0 group         content, list of what it includes
//   1 match         name, pattern, captures
//   2 begin, end    name, content, pattern, captures, pattern, captures, whether `end` comes last, list of includes
//   3 begin, while  the same, without whether `end` comes last
//   4 broken        name, pattern: vscode-textmate fails when it matches
//
// A list is its length and what is in it. An include is the number of a rule, or, from the count of rules on, one of
// `outside`. Captures are a list with three numbers for each: the group, the name, and the rule for what is inside or 0,
// which is the grammar itself and never one for a capture.

const [GROUP, MATCH, SPAN, WHILE, BROKEN] = [0, 1, 2, 3, 4];

/** As vscode-textmate copies a grammar: `null` becomes an empty object. */
function copy(x) {
  if (Array.isArray(x)) return x.map(copy);
  if (typeof x !== 'object') return x;
  return Object.fromEntries(
    Object.entries(x ?? {}).map(([key, value]) => [key, copy(value)])
  );
}

/** Texts by number. */
class Texts {
  list = [];
  #known = new Map();
  add(text) {
    if (!this.#known.has(text)) this.#known.set(text, this.list.push(text) - 1);
    return this.#known.get(text);
  }
}

/** Numbers as text: five bits to a character, and the last one of a number comes from a range of its own. */
function write(numbers) {
  let out = '';
  for (const n of numbers) {
    if (n >= 1024) out += String.fromCharCode(93 + (n >> 10));
    if (n >= 32) out += String.fromCharCode(93 + ((n >> 5) & 31));
    out += String.fromCharCode(48 + (n & 31));
    if (n >= 32768) throw Error(`${n} is too big`);
  }
  return out;
}
const list = (items) => [items.length, ...items];

/**
 * The file for a grammar. `asked` are the names of the rules that other grammars include, and `first` is the one to
 * begin with, which must not change anything.
 */
export function pack(grammar, asked = [], first = '$self') {
  const raw = copy(grammar);
  const top = { ...raw.repository };
  top.$self = { patterns: raw.patterns, name: raw.scopeName };
  const patterns = new Texts();
  const names = new Texts();
  const outside = new Texts();
  /** The groups of each pattern whose places are needed. */
  const groups = [];
  const rules = [];
  const numbers = new Map([[top.$self, 0]]);
  names.add('');

  function pattern(source) {
    const number = patterns.add(
      source.replace(/\\[^]/g, (pair) =>
        pair === '\\z' ? '$(?!\\n)(?<!\\n)' : pair
      )
    );
    groups[number] ??= new Set();
    return number;
  }
  /** The number of a name, which can hold texts of groups of a pattern, as in `meta.$1`. */
  function name(text, from) {
    if (!text) return 0;
    for (const [, a, b] of text.matchAll(
      /\$(\d+)|\$\{(\d+):\/(?:down|up)case\}/g
    ))
      groups[from].add(+(a ?? b));
    return names.add(text);
  }
  function captures(from, of, repository) {
    const all = Object.entries(from ?? {})
      .filter(([group]) => Number.isInteger(parseInt(group, 10)))
      .sort(([a], [b]) => a - b)
      .map(([group, desc]) => {
        groups[of].add(+group);
        if (!desc.patterns) return [+group, name(desc.name, of), 0];
        if (desc.match || desc.begin !== undefined)
          throw Error(`A capture of ${raw.name} is more than a group`);
        name(desc.contentName, of);
        return [+group, name(desc.name, of), rule(desc, repository)];
      });
    return [all.length, ...all.flat()];
  }
  function includes(all, repository) {
    return (all ?? []).map((desc) => {
      if (!desc.include) return rule(desc, repository);
      const found =
        desc.include === '$self'
          ? top.$self
          : desc.include[0] === '#' && repository[desc.include.slice(1)];
      if (found) return rule(found, repository);
      return { outside: outside.add(desc.include) };
    });
  }
  /** The number of a rule. The names it includes are those that are known where it is first met. */
  function rule(desc, repository) {
    if (rules[numbers.get(desc)]) return numbers.get(desc);
    if (!numbers.has(desc)) numbers.set(desc, Math.max(1, rules.length));
    const number = numbers.get(desc);
    const out = (rules[number] = []);
    if (desc.match) {
      const match = pattern(desc.match);
      out.push(MATCH, name(desc.name, match), match);
      out.push(...captures(desc.captures, match, repository));
    } else if (desc.begin === undefined) {
      if (desc.repository) repository = { ...repository, ...desc.repository };
      const all = desc.patterns ?? (desc.include && [desc]);
      out.push(GROUP, names.add(desc.contentName || ''));
      out.push(...list(includes(all, repository)));
    } else {
      const begin = pattern(desc.begin);
      const end = pattern(desc.while || desc.end || '\uffff');
      for (const [, group] of patterns.list[end].matchAll(/\\(\d+)/g))
        groups[begin].add(+group);
      if (typeof (desc.contentName ?? '') !== 'string') {
        out.push(BROKEN, 0, begin);
        return number;
      }
      out.push(desc.while ? WHILE : SPAN);
      out.push(name(desc.name, begin), name(desc.contentName, begin), begin);
      out.push(
        ...captures(desc.beginCaptures || desc.captures, begin, repository)
      );
      const last = desc.while ? desc.whileCaptures : desc.endCaptures;
      out.push(end, ...captures(last || desc.captures, end, repository));
      if (!desc.while) out.push(desc.applyEndPatternLast ? 1 : 0);
      out.push(...list(includes(desc.patterns, repository)));
    }
    return number;
  }

  const entries = asked.filter((entry) => top[entry]);
  rule(top[first], top);
  rule(top.$self, top);
  const injections = Object.entries(raw.injections ?? {});
  for (const [selector, desc] of injections)
    if (!desc.patterns)
      throw Error(`What ${raw.name} has for ${selector} isn't a list of rules`);
  const starts = [
    ...injections.map(([, desc]) => desc),
    ...entries.map((entry) => top[entry]),
  ].map((desc) => rule(desc, top));
  const all = rules.map((numbers) =>
    numbers.map((n) => (typeof n === 'number' ? n : rules.length + n.outside))
  );
  return {
    patterns: patterns.list,
    names: names.list,
    outside: outside.list,
    selectors: injections.map(([selector]) => selector),
    entries,
    numbers: write([
      ...groups.flatMap((some) => list([...some].sort((a, b) => a - b))),
      ...list(all.map((numbers) => numbers.length)),
      ...all.flat(),
      ...starts,
    ]),
  };
}

/**
 * What the rules of a file include from other grammars than the one with this scope: those that the grammar itself
 * leads to, for the key `''`, and those that each of its entries does, for `#name`.
 */
export function includes(file, scope) {
  const numbers = [];
  let n = 0;
  for (let i = 0; i < file.numbers.length; i++) {
    const c = file.numbers.charCodeAt(i);
    n = n * 32 + c - (c < 93 ? 48 : 93);
    if (c < 93) n = numbers.push(n) && 0;
  }
  let at = 0;
  const list = () => numbers.slice(at + 1, (at += 1 + numbers[at]));
  file.patterns.forEach(list);
  const rules = list().map((size) => numbers.slice(at, (at += size)));
  const starts = numbers.slice(at);
  /** The rules and the numbers of outside that a rule names. */
  const named = (rule) => {
    let i = 0;
    const [kind] = rule;
    const captures = () => {
      const from = i + 1;
      i = from + 3 * rule[i];
      return rule.slice(from, i).filter((n, k) => k % 3 === 2 && n);
    };
    const all = () => rule.slice(i + 1, i + 1 + rule[i]);
    if (kind === GROUP) return ((i = 2), all());
    if (kind === MATCH) return ((i = 3), captures());
    if (kind === BROKEN) return [];
    i = 4;
    const first = captures();
    i++;
    const last = captures();
    if (kind === SPAN) i++;
    return [...first, ...last, ...all()];
  };
  const own = file.selectors.length;
  const reach = (from) => {
    const seen = new Set(from);
    const out = [];
    for (const n of seen) {
      if (n < rules.length) {
        for (const next of named(rules[n])) seen.add(next);
        continue;
      }
      const include = file.outside[n - rules.length];
      const [other, name] = include.split('#');
      if (other !== scope) out.push(include);
      else if (!name) seen.add(0);
      else if (file.entries.includes(name))
        seen.add(starts[own + file.entries.indexOf(name)]);
    }
    return out;
  };
  return new Map([
    ['', reach([0, ...starts.slice(0, own)])],
    ...file.entries.map((name, i) => [`#${name}`, reach([starts[own + i]])]),
  ]);
}

/** The rules of a grammar that others include by name, for each scope. */
export function asked(grammars) {
  const names = new Map();
  const visit = (x) => {
    if (typeof x?.include === 'string' && x.include.indexOf('#') > 0) {
      const [scope, name] = x.include.split('#');
      if (!names.has(scope)) names.set(scope, new Set());
      names.get(scope).add(name);
    }
    for (const value of Object.values(x ?? {}))
      if (typeof value === 'object') visit(value);
  };
  for (const grammar of grammars) visit(grammar);
  return names;
}

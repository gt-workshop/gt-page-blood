// Writes the tables `languages.blood` and `theme.blood` from the installed Shiki.
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { asked, includes, pack } from './pack.mjs';
import { bundledLanguages, day, find, grammars, night } from './shiki.mjs';

const core = pathToFileURL(
  createRequire(find('shiki')).resolve('@shikijs/core')
);
const { normalizeTheme } = await import(core.href);
const textmate = createRequire(core).resolve('@shikijs/vscode-textmate');
const { Theme } = await import(pathToFileURL(textmate).href);

/** A struct of Blood without the fields that are empty. */
const struct = (name, fields) =>
  `${name} { ${Object.entries(fields)
    .filter(([, value]) => value !== undefined && value !== '')
    .map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
    .join(', ')} }`;
const table = (name, type, rows) =>
  `priv const ${name}: [${type}; ${rows.length}] = [\n${rows.map((row) => `    ${row},\n`).join('')}]\n`;

/**
 * For each grammar what its rules include from others, as `name` or `name#rule`, and the same for each of its own rules
 * that others include. Only what can lead to a grammar that something is injected into is of interest.
 */
function meetings() {
  const rules = asked(grammars.values());
  const names = new Map(
    Array.from(grammars.values(), (g) => [g.scopeName, g.name])
  );
  const all = new Map();
  for (const [name, g] of grammars) {
    const file = pack(g, [...(rules.get(g.scopeName) ?? [])]);
    const met = includes(file, g.scopeName);
    for (const [rule, outside] of met)
      all.set(
        name + rule,
        outside
          .map((include) => include.split('#'))
          .filter(([scope]) => names.has(scope))
          .map(([scope, rule]) => names.get(scope) + (rule ? `#${rule}` : ''))
      );
  }
  const targets = [...grammars.values()].flatMap((g) => g.injectTo ?? []);
  const open = new Set(
    Array.from(grammars.values())
      .filter(({ scopeName }) =>
        targets.some((to) => `${scopeName}.`.startsWith(`${to}.`))
      )
      .map((g) => g.name)
  );
  const leads = (key, seen = new Set()) => {
    if (open.has(key.split('#')[0])) return true;
    if (seen.has(key)) return false;
    seen.add(key);
    return (all.get(key) ?? []).some((next) => leads(next, seen));
  };
  return new Map(
    Array.from(all, ([key, met]) => [key, met.filter((to) => leads(to))])
  );
}

export function languages() {
  const met = meetings();
  const names = [...grammars.keys()].sort();
  const rows = names.map((name) => {
    const g = grammars.get(name);
    return struct('Language', {
      name,
      scope: g.scopeName,
      aliases: (g.aliases ?? []).join(' '),
      brings: (g.embeddedLangs ?? []).join(' '),
      later: (g.embeddedLangsLazy ?? []).join(' '),
      into: (g.injectTo ?? []).join(' '),
      selector: g.injectionSelector,
      meets: met.get(name).join(' '),
      hidden: name in bundledLanguages ? undefined : true,
    });
  });
  const entries = [...met]
    .filter(([key, meets]) => key.includes('#') && meets.length)
    .map(([name, meets]) => struct('Entry', { name, meets: meets.join(' ') }));
  return `/// The languages of Shiki 3.23. \`scripts/grammars.mjs\` writes this file.
namespace highlight

${table('LANGUAGES', 'Language', rows)}
/// What single rules of a language lead to, where others include them.
${table('ENTRIES', 'Entry', entries)}`;
}

export function theme() {
  const [light, dark] = [day, night].map((raw) =>
    Theme.createFromRawTheme(normalizeTheme(raw))
  );
  /** Pairs of colors by number, where 0 is none. */
  const numbers = (pairs) => (a, b) => {
    if (!a !== !b) throw Error('The themes color different things');
    if (!a) return undefined;
    const pair = [light, dark].map((t, i) => t.getColorMap()[[a, b][i]]);
    const found = pairs.findIndex((other) => `${other}` === `${pair}`);
    return found < 0 ? pairs.push(pair) : found + 1;
  };
  const [colors, grounds] = [[], []];
  const [color, ground] = [numbers(colors), numbers(grounds)];
  const [a, b] = [light.getDefaults(), dark.getDefaults()];
  color(a.foregroundId, b.foregroundId);
  ground(a.backgroundId, b.backgroundId);
  const rows = [];
  (function visit(one, other, scope) {
    const rules = [one, other].map((element) => element.match(''));
    let isOver = false;
    rules[0].forEach((rule, i) => {
      const same = rules[1][i];
      const within = [...rule.parentScopes].join(' ');
      // Those after the first one that fits everywhere are never asked.
      if (isOver) return;
      isOver = !within;
      if (within !== [...same.parentScopes].join(' ') || within.includes('>'))
        throw Error(`The themes differ for ${scope}`);
      if (rule.fontStyle !== same.fontStyle)
        throw Error(`The themes write ${scope} in different ways`);
      rows.push(
        struct('Tint', {
          scope,
          within,
          font: rule.fontStyle < 0 ? undefined : rule.fontStyle,
          color: color(rule.foreground, same.foreground),
          ground: ground(rule.background, same.background),
        })
      );
    });
    const names = Object.keys(one._children).sort();
    if (`${names}` !== `${Object.keys(other._children).sort()}`)
      throw Error(`The themes know different scopes in ${scope}`);
    for (const name of names)
      visit(
        one._children[name],
        other._children[name],
        scope ? `${scope}.${name}` : name
      );
  })(light._root, dark._root, '');
  const hex = (text) => `0x${text.slice(1).toLowerCase()}`;
  const pairs = colors.map(
    ([a, b]) => `Color { day: ${hex(a)}, night: ${hex(b)} }`
  );
  return `/// The themes github-light and github-dark. \`scripts/grammars.mjs\` writes this file.
namespace highlight

/// The colors of the themes. The first one is the one of all text that no rule colors.
${table('COLORS', 'Color', pairs)}
/// What the themes say about a scope and all that begin with it, the most specific first. Colors are numbers of
/// [[COLORS]] from 1 on, and \`ground\` is the number of a background.
${table('TINTS', 'Tint', rows)}`;
}

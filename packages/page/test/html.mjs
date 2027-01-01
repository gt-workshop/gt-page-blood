// What two screens have to have in common.
import assert from 'node:assert/strict';

/** What holds the id of an element. */
const HOLDS_IDS =
  /^(id|for|aria-(labelledby|describedby|controls|activedescendant)|popovertarget)$/;

/** The markup with a line for each element, its attributes in the same order, and its ids by number. */
export function plain(html) {
  const ids = new Map();
  const numbered = (id) => {
    if (!ids.has(id)) ids.set(id, `#${ids.size + 1}`);
    return ids.get(id);
  };
  return html
    .replaceAll('&#x27;', "'")
    .replace(/<\/(path|line|rect|circle)>/g, '')
    .replace(/<(\w+)((?: [\w:-]+="[^"]*")*) ?\/?>/g, (_, tag, given) => {
      const all = [...given.matchAll(/ ([\w:-]+)="([^"]*)"/g)]
        // React leaves out the last semicolon of a style, and the unit of a zero.
        .map(([, name, value]) => [
          name.toLowerCase(),
          value.replace(/;$/, '').replace(/:0px(?=;|$)/g, ':0'),
        ])
        // What a list holds is compared by itself, some pictures have a mark for styles that GT Page doesn't have, and no
        // class is as good as an empty one.
        .filter(([name]) => name !== 'selected' && name !== 'data-slot')
        .filter(([name, value]) => name !== 'class' || value)
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([name, value]) => {
          // What the choices of one list have in common is made up like an id.
          const isGroup = name === 'name' && given.includes(' type="radio"');
          const ids = isGroup
            ? [value]
            : HOLDS_IDS.test(name) && value.split(' ');
          const own = ids ? ids.map(numbered).join(' ') : value;
          return ` ${name}="${own}"`;
        });
      return `\n<${tag}${all.join('')}>`;
    });
}

/** What comes before a difference, and after it. */
const NEAR = { before: 12, after: 3 };
/** Two screens have to be the same. Otherwise this shows the first difference. To look for all of them takes minutes. */
export function assertSame(ours, theirs, what) {
  if (ours === theirs) return;
  const [own, lines] = [ours.split('\n'), theirs.split('\n')];
  let at = 0;
  while (own[at] === lines[at]) at++;
  const near = (all) =>
    all.slice(Math.max(0, at - NEAR.before), at + NEAR.after);
  assert.deepEqual(near(own), near(lines), what);
}

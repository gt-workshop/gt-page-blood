// What two screens have to have in common.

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
        .map(([, name, value]) => [name.toLowerCase(), value])
        // What a list holds is compared by itself.
        .filter(([name]) => name !== 'selected')
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([name, value]) => {
          const own = HOLDS_IDS.test(name)
            ? value.split(' ').map(numbered).join(' ')
            : value;
          return ` ${name}="${own}"`;
        });
      return `\n<${tag}${all.join('')}>`;
    });
}

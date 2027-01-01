// Markup of both versions, written so that the same screens give the same text.

/** The names by which one element means another. Each version makes them up in its own way. */
const NAMES = /^ (id|for|name|aria-labelledby|aria-describedby)="(.*)"$/;

/** The markup with a line for each element, and with its attributes in the same order. */
export function markup(html) {
  const names = new Map();
  const number = (name) => {
    if (!names.has(name)) names.set(name, names.size + 1);
    return names.get(name);
  };
  const written = (one) => {
    const text = one.replace(/^ [^=]*/, (name) => name.toLowerCase());
    const named = NAMES.exec(text);
    if (named) return ` ${named[1]}="${number(named[2])}"`;
    return text.replace(/^( style=".*);"$/, '$1"');
  };
  return html
    .replaceAll('&#x27;', "'")
    .replace(/<\/(path|line|rect|circle)>/g, '')
    .replace(/<(\w+)((?: [\w:-]+="[^"]*")*) ?\/?>/g, (_, tag, given) => {
      const all = (given.match(/ [\w:-]+="[^"]*"/g) ?? [])
        // The value of a list is compared by itself.
        .filter((one) => one !== ' selected=""')
        .map(written);
      return `\n<${tag}${all.sort().join('')}>`;
    });
}

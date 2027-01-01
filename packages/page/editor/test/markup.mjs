/** The markup with a line for each element and its attributes in the same order. */
export const plain = (html) =>
  html
    .replace(/<\/(path|line|rect|circle)>/g, '')
    .replace(/<(\w+)((?: [\w:-]+="[^"]*")*) ?\/?>/g, (_, tag, given) => {
      const all = (given.match(/ [\w:-]+="[^"]*"/g) ?? [])
        // The value of the list is compared by itself.
        .filter((one) => one !== ' selected=""')
        .map((one) => one.replace(/^ [^=]*/, (name) => name.toLowerCase()));
      return `\n<${tag}${all.sort().join('')}>`;
    });

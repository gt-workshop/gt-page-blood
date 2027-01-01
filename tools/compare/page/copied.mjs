/**
 * Runs in the page. HTML that Chrome has made of what somebody has selected, as lines: each element with what counts of it,
 * and each text. An id that a framework has made up says so, and ../names.mjs takes care of those.
 */
export function readCopied({ html, noise }) {
  const silent = [...noise.attributes, ...noise.references];
  const generated = noise.generatedIds.map((text) => new RegExp(text));
  const wrappers = noise.wrappers.join(', ');
  const lines = [];

  /** What an attribute says. Styles come in the order of the files that they are from. */
  const valueOf = ({ name, value }) => {
    if (name === 'id' && generated.some((one) => one.test(value)))
      return '(made up)';
    return name === 'style'
      ? value.split(/;\s*/).filter(Boolean).toSorted().join('; ')
      : value;
  };
  const write = (parent, depth) => {
    const indent = ' '.repeat(depth * 2);
    for (const node of parent.childNodes)
      if (node.nodeType === Node.TEXT_NODE)
        lines.push(`${indent}${JSON.stringify(node.data)}`);
      else if (node.matches(wrappers)) write(node, depth);
      else {
        const attributes = [...node.attributes]
          .filter(({ name }) => !silent.includes(name))
          .map((one) => `${one.name}=${JSON.stringify(valueOf(one))}`)
          .toSorted();
        lines.push(`${indent}${[node.localName, ...attributes].join(' ')}`);
        write(node, depth + 1);
      }
  };
  write(new DOMParser().parseFromString(html, 'text/html'), 0);
  return lines.join('\n');
}

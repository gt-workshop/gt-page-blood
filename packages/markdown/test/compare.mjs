// Finds where the two readers differ, and the smallest text that shows it.

/** A tree as text, with the fields of each node in the same order. */
export const shown = (tree) =>
  JSON.stringify(tree, (_, value) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((key) => [key, value[key]])
        )
      : value
  );

/** The smallest part of a text for which `differs` still holds, with simpler characters where they do. */
export function shrink(text, differs) {
  for (let size = text.length >> 1; size > 0; size >>= 1)
    for (let at = 0; at < text.length; ) {
      const shorter = text.slice(0, at) + text.slice(at + size);
      if (differs(shorter)) text = shorter;
      else at += size;
    }
  for (let i = 0; i < text.length; i++)
    for (const simple of 'a ') {
      if (text[i] === simple || text[i] === 'a') continue;
      const next = text.slice(0, i) + simple + text.slice(i + 1);
      if (differs(next)) text = next;
    }
  return text;
}

/** A tree with one node in each line. */
export function outline(tree) {
  if (!tree.type) return `a mistake in ${tree.line}:${tree.column}`;
  const lines = ({ type, at, children = [], ...fields }, indent) => [
    `${indent}${type} ${at?.join('-') ?? '?'} ${JSON.stringify(fields)}`,
    ...children.flatMap((child) => lines(child, `${indent}  `)),
  ];
  return lines(tree, '').join('\n');
}

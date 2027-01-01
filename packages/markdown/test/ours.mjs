// What ours reads, in the shape of mdast.

const NOWHERE = 0xffffffff;

const page = { matter: true, table: true, gfm: true };
const none = { matter: false, table: false, gfm: false };
const WAYS = {
  plain: none,
  tables: { ...none, table: true },
  md: page,
  mdx: page,
  tags: none,
};

const lower = (text) => text[0].toLowerCase() + text.slice(1);

/** What the fields of a kind are called in mdast, where that differs. */
const FIELDS = {
  List: ({ ordered, start, spread }) => ({
    ordered,
    start: ordered ? start : null,
    spread,
  }),
  ListItem: ({ spread, checked }) => ({ spread, checked: checked ?? null }),
  Code: ({ lang, meta, value }) => ({
    lang: lang ?? null,
    meta: meta ?? null,
    value,
  }),
  Definition: titled,
  Link: titled,
  Image: titled,
  Table: ({ align }) => ({
    align: align.map((side) => (side === 'None' ? null : lower(side))),
  }),
  LinkReference: referring,
  ImageReference: referring,
  FlowElement: element,
  TextElement: element,
};
function titled({ title, ...rest }) {
  return { ...rest, title: title ?? null };
}
function referring({ reference, ...rest }) {
  return { ...rest, referenceType: lower(reference) };
}
function element({ name, attributes }) {
  return { name: name ?? null, attributes: attributes.map(attribute) };
}
function attribute({ name = null, value, from, to }) {
  const at = [from, to];
  if (value === 'None') return { name, value: null, at };
  if (value.$ === 'Text') return { name, value: value._0, at };
  if (name === null) return { name, code: value.code, at };
  return { name, code: value.code, literal: value.literal?._0, at };
}

const NAMES = {
  Esm: 'mdxjsEsm',
  FlowExpression: 'mdxFlowExpression',
  TextExpression: 'mdxTextExpression',
  FlowElement: 'mdxJsxFlowElement',
  TextElement: 'mdxJsxTextElement',
};
const PARENTS = new Set(
  [
    'Root Paragraph Heading Blockquote List ListItem FootnoteDefinition Table',
    'TableRow TableCell Emphasis Strong Delete Link LinkReference',
    'FlowElement TextElement',
  ]
    .join(' ')
    .split(' ')
);

function tree({ nodes }, id) {
  const { kind, from, to, child } = nodes[id];
  const { $: name, ...fields } = typeof kind === 'string' ? { $: kind } : kind;
  const node = {
    type: NAMES[name] ?? lower(name),
    ...(FIELDS[name]?.(fields) ?? fields),
    at: from === NOWHERE ? null : [from, to],
  };
  if (PARENTS.has(name)) {
    node.children = [];
    for (let id = child; id !== NOWHERE; id = nodes[id].next)
      node.children.push(tree({ nodes }, id));
  }
  return node;
}

/** The tree that a build reads, or the line and the column of a mistake. */
export function read(markdown, text, way) {
  const hasMistakes = way === 'mdx' || way === 'tags';
  try {
    const nodes = hasMistakes
      ? markdown.parseMdx(text, WAYS[way])
      : markdown.parse(text, WAYS[way]);
    const root = tree(nodes, 0);
    each(root, countUnits(markdown, text));
    // The original only knows the values of attributes when it is asked for them.
    if (way === 'mdx') each(root, (part) => delete part.literal);
    return root;
  } catch (error) {
    if (error.type !== 'markdown.Mistake') throw error;
    return { line: error.value.line, column: error.value.column };
  }
}

/** Does something with every node and attribute. */
function each(node, change) {
  change(node);
  node.attributes?.forEach(change);
  for (const child of node.children ?? []) each(child, change);
}

/** Changes places to units of UTF-16. The fast build gives those, and the checked one counts bytes as native code does. */
function countUnits(markdown, text) {
  if (markdown.parse('ä', none).nodes[0].to === 1) return () => {};
  const bytes = Buffer.from(text.replace(/^\ufeff/, ''));
  const units = (at) => bytes.toString('utf8', 0, at).length;
  return (part) => {
    part.at = part.at?.map(units) ?? null;
  };
}

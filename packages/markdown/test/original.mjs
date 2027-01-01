// What the original reads: the trees of micromark and mdast, in each way that it is used.
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const app = createRequire(
  new URL('../../../apps/page/package.json', import.meta.url)
);
/** `require` as a package sees it that `from` can reach. */
const inside = (from, name) => createRequire(from.resolve(name));
const load = (from, name) => import(pathToFileURL(from.resolve(name)).href);

const { fromMarkdown } = await load(app, 'mdast-util-from-markdown');
const { frontmatter } = await load(app, 'micromark-extension-frontmatter');
const { frontmatterFromMarkdown } = await load(app, 'mdast-util-frontmatter');
const { gfm } = await load(app, 'micromark-extension-gfm');
const { gfmFromMarkdown } = await load(app, 'mdast-util-gfm');
const { mdxjs } = await load(app, 'micromark-extension-mdxjs');
const { mdxFromMarkdown } = await load(app, 'mdast-util-mdx');
const { gfmTable } = await load(
  inside(app, 'micromark-extension-gfm'),
  'micromark-extension-gfm-table'
);
const { gfmTableFromMarkdown } = await load(
  inside(app, 'mdast-util-gfm'),
  'mdast-util-gfm-table'
);

const page = [
  [frontmatter(), gfm({ singleTilde: false })],
  [frontmatterFromMarkdown(), gfmFromMarkdown()],
];
const WAYS = {
  /** CommonMark */
  plain: [[], []],
  /** Guides */
  tables: [[gfmTable()], [gfmTableFromMarkdown()]],
  /** Files, and pasted text */
  md: page,
  mdx: [
    [...page[0], mdxjs({ addResult: false })],
    [...page[1], mdxFromMarkdown()],
  ],
  /** The attributes of one element */
  tags: [[mdxjs({ addResult: true })], [mdxFromMarkdown()]],
};
export const ways = Object.keys(WAYS);

/** The tree, or for a mistake in MDX the line and the column that the app shows. */
export function read(text, way) {
  const [extensions, mdastExtensions] = WAYS[way];
  try {
    return tree(fromMarkdown(text, { extensions, mdastExtensions }));
  } catch (error) {
    if (!error.ruleId) throw error;
    const [, line, column] =
      /\((\d+):(\d+)-\d+:\d+\)$/.exec(error.message) ?? [];
    return {
      line: error.line ?? Number(line),
      column: error.column ?? Number(column),
    };
  }
}

/** A node in the shape that ours gets. Positions become `at`. */
function tree({ position, children, data, attributes, ...node }) {
  // It is written on whatever the first paragraph with a box is in, and only counts for an item.
  if (node.type !== 'listItem') delete node.checked;
  if (children) node.children = children.map(tree);
  if (attributes) node.attributes = attributes.map(attribute);
  node.at = place(position);
  return node;
}

const place = (position) =>
  position ? [position.start.offset, position.end.offset] : null;

function attribute({ name = null, value, position }) {
  if (name === null) return { name, code: value, at: place(position) };
  if (typeof value !== 'object' || value === null)
    return { name, value, at: place(position) };
  const literal = value.data?.estree && literalOf(value.data.estree);
  return { name, code: value.value, literal, at: place(position) };
}

/** The value that the app takes from an expression, or from a list of texts. */
function literalOf({ body: [statement] }) {
  const { type, value, elements } = statement?.expression ?? {};
  if (type === 'ArrayExpression') {
    const items = elements.map(
      (item) => item?.type === 'Literal' && item.value
    );
    return items.every((item) => typeof item === 'string') ? items : undefined;
  }
  const fits =
    typeof value === 'number'
      ? Number.isFinite(value)
      : typeof value === 'string' || typeof value === 'boolean';
  return type === 'Literal' && fits ? value : undefined;
}

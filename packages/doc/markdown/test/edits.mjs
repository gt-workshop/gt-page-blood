// Compares components and their source with the original: attributes, documentation blocks, tabs and source edits.
import assert from 'node:assert/strict';
import { damaged, randomComponent, randomLabel } from './components.mjs';
import * as original from './original.mjs';
import { randomPage } from './pages.mjs';
import { runs, same } from './runs.mjs';

const NAMES = 'title name description href type src defaultOpen value label id';
const SOURCES = [undefined, 'https://x.y/docs/a.md', 'http://h/i', 'bad'];

/** Random components with text around them, as the original reads them. */
function randomDocument(c) {
  for (;;) {
    const parts = [c.pick(['a', '# b', '- c', '![d](/landscape.svg)'])];
    for (const _ of Array(1 + c.below(2)))
      parts.push(
        c.is(0.8) ? randomComponent(c) : `e ${randomComponent(c, 'Note')} **f**`
      );
    const doc = original.read(c.is(0.5) ? parts.join('\n\n') : parts[1], 'mdx');
    if (doc.type) return doc;
  }
}
/** Every node in a document with its position. */
function nodesIn(json) {
  const found = [];
  original.schema.nodeFromJSON(json).descendants((node, pos) => {
    found.push({ node, pos });
  });
  return found;
}
const isComponent = ({ node }) => node.type.name === 'mdx_component';
const isElement = ({ node }) => /^mdx_(component|span)$/.test(node.type.name);

runs('Attributes, documentation blocks and tabs', 1200, (c, build) => {
  for (const { node } of nodesIn(randomDocument(c)).filter(isElement)) {
    const json = c.is(0.2) ? damaged(c, node.toJSON()) : node.toJSON();
    same(build, 'props', json, NAMES);
    same(build, 'docsBlock', json, c.pick(SOURCES));
    const text = randomLabel(c);
    same(build, 'editItem', json, c.pick(['label', 'description']), text);
    same(build, 'tabs', json);
    const index = c.below(node.childCount + 1);
    same(build, 'renameTab', json, index, randomLabel(c));
    same(build, 'addTab', json, randomLabel(c));
    same(build, 'removeTab', json, index);
  }
});

const { schema } = original;
const { NodeSelection, Selection, TextSelection } = original.state;

function randomSelection(c, doc) {
  if (c.is(0.05)) return 'all';
  const at = () => doc.resolve(c.below(doc.content.size + 1));
  if (c.is(0.1)) {
    const found = nodesIn(doc.toJSON()).filter(({ node }) =>
      NodeSelection.isSelectable(node)
    );
    return `node ${c.pick(found).pos}`;
  }
  const selection = c.is(0.5)
    ? Selection.near(at())
    : TextSelection.between(at(), at());
  return original.selectionText(selection);
}

runs('Closing tabs', 800, (c, build) => {
  const json = randomDocument(c);
  const doc = schema.nodeFromJSON(json);
  const groups = nodesIn(json).filter(
    (found) => isComponent(found) && found.node.attrs.name === 'Tabs'
  );
  for (const { node, pos } of groups) {
    const [index, active] = [0, 1].map(() => c.below(node.childCount));
    same(build, 'closeTab', json, randomSelection(c, doc), pos, index, active);
  }
});

/** What someone may write instead of a source. */
function randomSource(c, before) {
  const share = c.next();
  if (share < 0.25) return c.pick(original.templates);
  if (share < 0.3)
    return c.pick(['', ' \n ', '<A>', 'a', '</A>', '{', '<A/>\n\nb']);
  if (share < 0.5) return randomComponent(c);
  if (share < 0.6) return c.pick(['<b>c</b>', '<B/>', '<B>c *d*</B>', '<></>']);
  const at = c.below(before.length + 1);
  const piece = c.pick([
    '',
    'a',
    '\n\n',
    '<B/>',
    '**c**',
    '>',
    '# ',
    '\n\n<A>\n\n',
  ]);
  const after = before.slice(0, at) + piece + before.slice(at + c.below(3));
  // Half of an emoji isn't text.
  return after.toWellFormed();
}

runs('Source edits', 1200, (c, build) => {
  const json = randomDocument(c);
  const doc = schema.nodeFromJSON(json);
  const selection = randomSelection(c, doc);
  const all = nodesIn(json);
  const targets = all.filter(
    (found) => isElement(found) || found.node.isTextblock
  );
  const pos = c.is(0.2) ? undefined : c.pick(targets).pos;
  const before = same(build, 'targetSource', json, pos);
  same(
    build,
    'editSource',
    json,
    selection,
    pos,
    randomSource(c, before),
    false
  );
  const whole = original.write(json, 'source');
  same(build, 'editSource', json, selection, pos, randomSource(c, whole), true);
});

// A page has more than its source says, such as a title. What nobody changes there has to stay as it is.
runs('Source edits of whole pages', 800, (c, build) => {
  const json = randomPage(c);
  const selection = randomSelection(c, schema.nodeFromJSON(json));
  const source = randomSource(c, original.write(json, 'source'));
  same(build, 'editSource', json, selection, undefined, source, true);
});

runs('Lines with a tag or a command', 600, (c, build) => {
  const LINES = [
    ...[
      '/tabs',
      '<Tabs>',
      '/jsx',
      '<A>',
      '<A.b>',
      '<A b="c">',
      '<A b>',
      '<A/>',
    ],
    ...['<A />', '<b>', ' <A> ', '<A', '<A>b', '<A b={c > d}>', '<A b=">">'],
    ...[
      '<>',
      '<A\u00a0b>',
      '<A  >',
      '<1>',
      '<-a>',
      '<A b={{c: 1}}>',
      '<A}>',
      '',
    ],
    ...['<A b=c>', '<!-- -->', '</A>', '< A>', '<a:b>', '<Tabs >', '/tabs x'],
  ];
  const text = c.pick(LINES);
  const line = schema.node('paragraph', null, text ? [schema.text(text)] : []);
  const blocks = [line, ...c.some(2, () => schema.node('paragraph'))];
  const doc = schema.node('doc', { format: c.pick(['page', 'mdx']) }, blocks);
  const json = doc.toJSON();
  same(build, 'renderLine', json, randomSelection(c, doc), 0);
  assert.equal(build.tabsTemplate(), original.templates[0]);
});

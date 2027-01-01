// Components as the program shows them: what it writes on their elements, and controls of some size.
import { Fragment } from 'prosemirror-model';
import { schema } from 'app/editor/schema.ts';
import { randomNode } from '../../../../test/random.mjs';
import { longer } from '../../../test/page/longer.mjs';

const component = (name, content) =>
  schema.nodes.mdx_component.create(
    { name, open: `<${name}>`, close: `</${name}>` },
    content
  );
const some = (c, least, make) =>
  Array.from({ length: least + c.below(4) }, () => make());
/** Any blocks, or none as in most cards. */
const content = (c) =>
  c.is(0.3)
    ? []
    : some(c, 1, () =>
        longer(
          c,
          randomNode(c, c.is(0.7) ? 'paragraph' : 'bullet_list', 2),
          false,
          'mdx'
        )
      );
const file = (c, depth = 0) =>
  c.is(0.6 + depth * 0.2)
    ? component('File')
    : component(
        'Folder',
        some(c, 1, () => file(c, depth + 1))
      );
const GROUPS = [
  (c) =>
    component(
      'Cards',
      some(c, 1, () => component('Card', content(c)))
    ),
  (c) =>
    component(
      'Accordions',
      some(c, 1, () => component('Accordion', content(c)))
    ),
  (c) =>
    component(
      'Files',
      some(c, 1, () => file(c))
    ),
  (c) =>
    component(
      'Tabs',
      some(c, 1, () => component('Tab', content(c)))
    ),
  (c) => component('Callout', content(c)),
  () => component('Video'),
];

/** The same document with some groups among its blocks. */
export function withGroups(c, doc) {
  const blocks = [];
  doc.forEach((block) => void blocks.push(block));
  do blocks.splice(c.below(blocks.length + 1), 0, c.pick(GROUPS)(c));
  while (c.is(0.5));
  return doc.copy(Fragment.from(blocks));
}

const TONES = ['info', 'tip', 'success', 'warning', 'error'];
const DOCS = /^(Cards?|Accordions?|Files?|Folder|Callout|Video)$/;
/** What the program knows about a component: the facts that its elements show. */
function facts(c, node) {
  const { name } = node.attrs;
  if (name === 'Tabs') return { tab: c.below(node.childCount) };
  if (!DOCS.test(name)) return {};
  return {
    docs: name,
    ...(name === 'Callout' && { tone: c.pick(TONES) }),
    ...(/^(Accordion|Folder)$/.test(name) && { closed: c.is(0.4) }),
  };
}
/** That of all components in a document, by their positions, with the size of what is in their bars. */
export function dresses(c, doc) {
  const all = [];
  doc.descendants((node, at) => {
    if (!/^mdx_(component|span)$/.test(node.type.name)) return;
    // In a line there is always something in them.
    const hasSize = node.isInline || c.is(0.8);
    const size = hasSize && [10 + c.below(60), 8 + c.below(50)];
    all.push({ at, ...facts(c, node), ...(size && { size }) });
  });
  return all;
}

/** Writes that on the elements of a component, as the program would. */
export function wear(dom, { docs, tone, closed, tab, size }) {
  const [bar, body] = dom.children;
  if (docs) dom.dataset.docs = docs;
  if (tone) dom.dataset.tone = tone;
  if (closed) dom.dataset.jsxCollapsed = '';
  if (tab !== undefined) {
    dom.classList.add('jsx-tabs');
    for (const [i, panel] of [...body.children].entries())
      panel.hidden = i !== tab;
  }
  if (size) {
    const thing = bar.appendChild(document.createElement(bar.localName));
    const [width, height] = size.map((n) => `${n}px`);
    Object.assign(thing.style, { display: 'inline-block', width, height });
  }
  if (bar.localName === 'span') return;
  // Nearly all have words in them, which Chrome counts as selected too. Nobody sees these.
  const words = bar.appendChild(document.createElement('i'));
  words.textContent = 'Name';
  words.style = 'position: absolute; opacity: 0; pointer-events: none';
}
/** Where the bar of a component is. In a line, that is what is in it. */
export const barOf = (dom) =>
  (dom.localName === 'span' && dom.firstChild.firstChild) || dom.firstChild;

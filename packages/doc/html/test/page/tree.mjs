// Elements of a page, made at random and written as a list for our code.
import { randomStyle } from './styles.mjs';

const BLOCKS = [
  'p',
  'p',
  'div',
  'div',
  'h1',
  'h2',
  'h4',
  'h6',
  'blockquote',
  'pre',
  'section',
  'table',
  'article',
  'dl',
];
const LISTS = ['ul', 'ol', 'li', 'li'];
const INLINE = [
  'span',
  'span',
  'b',
  'strong',
  'i',
  'em',
  'u',
  's',
  'del',
  'a',
  'code',
  'font',
  'sup',
  'label',
];
const LEAVES = ['br', 'br', 'hr', 'img', 'input'];
const TABLES = [
  'tbody',
  'tr',
  'td',
  'th',
  'thead',
  'colgroup',
  'caption',
  'tfoot',
];
const HIDDEN = [
  'script',
  'style',
  'title',
  'head',
  'noscript',
  'object',
  'template',
  'svg',
  'body',
];
export const WORDS = [
  'a',
  'word',
  'two words',
  ' ',
  '  ',
  '\n',
  ' \n ',
  '\t',
  'x ',
  ' x',
  ' x ',
  'a\nb',
  'a\r\nb',
  'a\rb',
  '\u00a0',
  ' \u00a0',
  'x\u00a0',
  '\u00a0 y',
  'é',
  '😀',
  ' 漢字 ',
  'a  b   c',
  '<b>',
  '&amp;',
  '"',
  '\f',
  '\u2003',
  '\u200b',
  '\ufeff',
  'one\n\ntwo',
];
const STARTS = [
  '1',
  '2',
  '0',
  '-3',
  '2.5',
  '',
  ' 7 ',
  '1e3',
  '0x1F',
  '0b11',
  '0o17',
  '0b12',
  'x',
  '3 4',
  '+5',
  'Infinity',
  '-Infinity',
  'infinity',
  '.5',
  '5.',
  '.',
  '\u00a06',
  '1_0',
  '-0',
  '1e999',
  '0X1f',
  'NaN',
  '-0x1',
];
const LINKS = [
  'https://example.org',
  '/a',
  '',
  '#x',
  'javascript:run()',
  'mailto:a@b.c',
  ' x ',
];
const IMAGES = [
  'data:image/png;base64,AA',
  '/landscape.svg',
  'https://example.org/a.png',
  '',
  'DATA:image/GIF;base64,',
];

function attributes(c, name) {
  const out = {};
  if (c.is(0.25)) out.style = randomStyle(c);
  if (name === 'a' && c.is(0.8)) out.href = c.pick(LINKS);
  if (name === 'a' && c.is(0.3)) out.title = c.pick(['t', '']);
  if (name === 'img' && c.is(0.9)) out.src = c.pick(IMAGES);
  if (name === 'img' && c.is(0.5)) out.alt = c.pick(['Hills', '']);
  if (name === 'ol' && c.is(0.6)) out.start = c.pick(STARTS);
  if (name === 'pre' && c.is(0.4)) out['data-info'] = c.pick(['js', '', 'a b']);
  if ((name === 'pre' || name === 'code') && c.is(0.3))
    out['data-mdx'] = c.pick(['html', '', 'HTML', 'x']);
  if ((name === 'div' || name === 'span') && c.is(0.2)) {
    Object.assign(out, {
      'data-jsx': 'Note',
      'data-open': '<Note>',
      'data-close': '</Note>',
    });
    if (c.is(0.2)) delete out[c.pick(['data-jsx', 'data-open', 'data-close'])];
    if (c.is(0.3)) out['data-compact'] = '';
    if (c.is(0.3)) out['data-indented'] = 'x';
  }
  if (c.is(name === 'h1' ? 0.5 : 0.05))
    out.class = c.pick([
      'doc-title',
      'a doc-title\tb',
      'doc-titles',
      'Doc-Title',
      '\u00a0doc-title',
      'x\ndoc-title',
    ]);
  return out;
}

function randomName(c, parent) {
  if ((parent === 'ul' || parent === 'ol') && c.is(0.8))
    return c.pick(['li', 'li', 'li', 'ul', 'ol']);
  if (/^(table|t|col)/.test(parent) && c.is(0.6)) return c.pick(TABLES);
  return c.pick(
    c.pick([
      BLOCKS,
      BLOCKS,
      LISTS,
      INLINE,
      INLINE,
      INLINE,
      LEAVES,
      c.is(0.3) ? TABLES : INLINE,
      c.is(0.3) ? HIDDEN : LEAVES,
    ])
  );
}
function addSome(c, parent, words, depth) {
  const count = depth === 0 ? 1 + c.below(6) : c.below(4);
  for (let i = 0; i < count; i++) {
    if (c.is(0.4)) {
      parent.append(c.some(() => c.pick(words), 1, 0.3).join(''));
    } else if (c.is(0.04)) {
      parent.append(document.createComment(c.pick(words)));
    } else {
      const name = randomName(c, parent.localName);
      const child = document.createElement(name);
      for (const [key, value] of Object.entries(attributes(c, name)))
        child.setAttribute(key, value);
      if (depth < 6 && !(LEAVES.includes(name) && c.is(0.9)))
        addSome(c, child, words, depth + 1);
      parent.append(child);
    }
  }
}
/** An element with random content, in which nothing follows the rules of HTML. Plain ones have only letters of ASCII. */
export function randomElement(c, isPlain = false) {
  const root = document.createElement(
    c.pick(['div', 'div', 'body', 'span', 'p', 'li'])
  );
  addSome(
    c,
    root,
    isPlain ? WORDS.filter((word) => /^[\0-\x7f]*$/.test(word)) : WORDS,
    0
  );
  return root;
}

/** Every node in an element in the order of the source, itself first. */
export function nodesIn(element) {
  const nodes = [element];
  for (const child of element.childNodes) nodes.push(...nodesIn(child));
  return nodes;
}
/** Those nodes as the program around our code reads them. */
export function written(nodes) {
  const numbers = new Map(nodes.map((node, i) => [node, i]));
  return nodes.map((node) => {
    const parent = numbers.get(node.parentNode) ?? 0;
    if (node.nodeType === 3) return [parent, 'text', node.nodeValue];
    if (node.nodeType !== 1) return [parent, 'comment', node.nodeValue];
    return [
      parent,
      'element',
      node.nodeName.toLowerCase(),
      [...node.attributes].map((a) => [a.name, a.value]),
    ];
  });
}

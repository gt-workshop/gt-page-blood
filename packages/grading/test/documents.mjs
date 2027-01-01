// Random documents with text to grade, and random edits of them.
import {
  randomMarks,
  randomNode,
  randomPosition,
  randomRange,
  randomSlice,
} from '../../doc/test/random.mjs';
import { blockFormat, schema, state } from './original.mjs';

const SENTENCES = [
  'We quickly left the house.',
  'The bridge was built by two friends, and it was quickly repaired after the storm of that year.',
  'It really is not uncommon that, in order to make a decision, we utilize a number of very different methods.',
  'Perhaps the results might be seen as somewhat interesting.',
  'Mr. Smith ran quickly to St. James at 10 a.m. Eastern time.',
  '“Is that so?” she asked. “Très bien!”',
  'The epistemological presuppositions of contemporary jurisprudence notwithstanding, practitioners habitually circumvent them.',
  'See https://example.com/a?b=c or 日本 😀 café.',
  '入り口で切符をお見せください。',
  'No.',
];
const PARTS = [
  ...SENTENCES.flatMap((text) => text.split(/(?<=[ ,.])/)),
  ' ',
  '. ',
  '😀',
  '😃',
  'é',
  '\u00a0',
];
const KEYBOARD = [
  ' ',
  '.',
  'a',
  'e',
  'quickly ',
  'very',
  '😀',
  'é',
  ',',
  '\u00a0',
  '"',
  '{',
  '<',
  ':',
  '\\',
];

export const sentence = (c) => c.pick(SENTENCES);
/** Some sentences, or some pieces of them. */
export function prose(c) {
  const from = c.is(0.7) ? SENTENCES : PARTS;
  const parts = Array.from(
    { length: 1 + c.below(from === PARTS ? 12 : 4) },
    () => c.pick(from)
  );
  return parts.join(from === PARTS ? '' : ' ');
}
const words = (c) =>
  prose(c)
    .slice(0, 1 + c.below(20))
    .replace(/[\ud800-\udbff]$/, '') || 'a';

const TAGS = [
  '<b>',
  '</b>',
  '<br>',
  '<BR/>',
  '<p class="a>b">',
  '</p>',
  '<li>',
  '<!-- We quickly left. -->',
  '<!--',
  '-->',
];
const MORE_TAGS = [
  '<script>very()</script>',
  '<style',
  '</style >',
  '<!doctype html>',
  "<a href='x'>",
  '<1>',
  '< b>',
  '<x-y z>',
  '<',
];
export const html = (c) =>
  Array.from({ length: 1 + c.below(8) }, () =>
    c.is(0.5) ? words(c) : c.pick(c.is(0.7) ? TAGS : MORE_TAGS)
  ).join('');
const EXPRESSIONS = [
  '{props.name}',
  '{/* We quickly left. */}',
  '{ /* a */ }',
  '{/* a */ b}',
  '{/* a */}',
  '{"quickly"}',
  '{',
];

const STRINGS = [
  '2.1.0',
  'getting-started',
  'GT',
  '',
  'https://example.org/more details',
  '../a b/c.md',
  'C:\\a b',
  '入り口で切符',
  ' x y ',
];
const text = (c) =>
  c.is(0.3)
    ? c.pick(STRINGS)
    : c.is(0.8)
      ? sentence(c)
      : `${words(c)}${c.pick(['\n', '"', '\\', '\t', '/'])}${sentence(c)}`;
/** What a file of data holds. */
function data(c, depth = 0) {
  const some = (make) => Array.from({ length: c.below(4) }, make);
  if (depth < 3 && c.is(0.5 - depth * 0.1))
    return some(() => data(c, depth + 1));
  if (depth < 3 && c.is(0.5))
    return Object.fromEntries(
      some(() => [c.is(0.7) ? words(c) : `k${c.below(9)}`, data(c, depth + 1)])
    );
  return c.is(0.8) ? text(c) : c.pick([null, true, 12, -0.5]);
}
/** Writes data as YAML in the ways that people do. */
function yaml(c, value, indent = '') {
  const inner = indent + (c.is(0.8) ? '  ' : '    ');
  if (Array.isArray(value) && value.length && c.is(0.8))
    return value
      .map((item) => `\n${indent}- ${yaml(c, item, inner).trimStart()}`)
      .join('');
  if (
    value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length &&
    c.is(0.9)
  ) {
    const key = (name) =>
      /^[a-z]\w*$/i.test(name) ? name : JSON.stringify(name);
    return Object.entries(value)
      .map(([name, item]) => `\n${indent}${key(name)}: ${yaml(c, item, inner)}`)
      .join('');
  }
  if (typeof value !== 'string' || c.is(0.2)) return JSON.stringify(value);
  if (c.is(0.2))
    return `'${value.replaceAll("'", "''").replace(/\s*\n\s*/g, ' ')}'`;
  const lines = value.split('\n').filter((line) => line.trim());
  if (lines.length && c.is(0.3))
    return `${c.pick(['|', '>', '|-', '>+'])}${lines.map((line) => `\n${inner}${line.trim()}`).join('')}`;
  return (
    lines.join(' ') +
    c.pick(['', '', ' # We quickly left.', `\n${indent}  ${sentence(c)}`])
  );
}
export function json(c) {
  return harmed(c, JSON.stringify(data(c), null, c.pick([0, 2])));
}
export function someYaml(c) {
  const source = Array.from({ length: 1 + c.below(2) }, () =>
    yaml(c, data(c)).replace(/^\n/, '')
  ).join('\n---\n');
  return harmed(c, c.is(0.1) ? `%YAML 1.2\n---\n${source}` : source);
}
/** Now and then something is wrong in a file, or looks odd. */
function harmed(c, source) {
  if (c.is(0.7)) return source;
  const at = c.below(source.length + 1);
  const made =
    source.slice(0, at) +
    c.pick([
      '"',
      ':',
      ' ',
      '\n',
      '\\',
      ',',
      '&a ',
      '!!str ',
      '*a',
      '😀',
      '\t',
      ']',
    ]) +
    source.slice(at + c.below(2));
  return made.toWellFormed();
}

const CODE = ['ts', 'JS title="x"', 'css', 'sh', ' python '];
const blocks = {
  paragraph: (c) => inline(c),
  heading: (c) => inline(c),
  code_block: (c, attrs) => {
    const { info } = attrs;
    const made = /json/i.test(info)
      ? json(c)
      : /ya?ml/i.test(info)
        ? someYaml(c)
        : prose(c);
    return made ? [schema.text(made)] : [];
  },
  mdx_block: (c, attrs) => {
    const source = attrs.html
      ? html(c)
      : c.is(0.5)
        ? `---${c.pick(['', ' '])}\n${someYaml(c)}\n---`
        : c.pick(EXPRESSIONS) + words(c);
    return [schema.text(source)];
  },
};
const attributes = {
  heading: (c) => ({ level: 1 + c.below(6) }),
  code_block: (c) => ({
    info: c.is(0.6)
      ? c.pick(['json', 'yaml', 'YML a', 'Json'])
      : c.pick(['', 'md', ...CODE]),
  }),
  mdx_block: (c) => ({ html: c.is(0.5) }),
};
const { marks } = schema;
/** Pieces of a line: text, mostly without marks, code, expressions, HTML and now and then something that isn't text. */
function piece(c) {
  if (c.is(0.55)) return schema.text(prose(c));
  if (c.is(0.3)) return schema.text(words(c), [marks.code.create()]);
  if (c.is(0.3))
    return schema.text(c.pick([...TAGS, ...MORE_TAGS]), [
      marks.mdx_inline.create({ html: true }),
    ]);
  if (c.is(0.4))
    return schema.text(c.pick(EXPRESSIONS), [
      marks.mdx_inline.create({ html: false }),
    ]);
  if (c.is(0.6)) return schema.text(words(c), randomMarks(c));
  return randomNode(c, c.pick(['hard_break', 'google_object', 'mdx_span']), 3);
}
const inline = (c) =>
  c.is(0.5)
    ? [schema.text(prose(c))]
    : Array.from({ length: c.below(6) }, () => piece(c));
function block(c) {
  if (c.is(0.12))
    return randomNode(
      c,
      c.pick([
        'bullet_list',
        'blockquote',
        'google_table',
        'mdx_component',
        'image',
        'title',
      ])
    );
  const name = c.is(0.6) ? 'paragraph' : c.pick(Object.keys(blocks));
  const attrs = attributes[name]?.(c) ?? null;
  return schema.nodes[name].create(attrs, blocks[name](c, attrs));
}
export function gradedDocument(c, count = 1 + c.below(8)) {
  const doc = schema.nodes.doc.create(
    null,
    Array.from({ length: count }, () => block(c))
  );
  doc.check();
  return doc;
}

/**
 * Whether a document has data in a script without spaces between its words. Native code has no dictionary for those, so
 * it has to guess whether such a value is one word or several: see packages/segments/unspaced.blood.
 */
export function hasGuesses(doc) {
  let found = false;
  doc.descendants((node) => {
    found ||=
      node.isTextblock &&
      /json|yaml/.test(blockFormat(node)) &&
      isUnspaced(node.textContent);
  });
  return found;
}
export const isUnspaced = (text) => /[\p{scx=Han}\p{scx=Hiragana}]/u.test(text);

/** Most edits are somebody typing. */
const EDITS = {
  type(c, tr) {
    const pos = inText(c, tr.doc);
    if (pos !== undefined)
      tr.insertText(c.is(0.7) ? c.pick(KEYBOARD) : prose(c), pos);
  },
  erase(c, tr) {
    const pos = inText(c, tr.doc);
    if (pos === undefined) return;
    const at = tr.doc.resolve(pos);
    const from = randomPosition(
      c,
      tr.doc,
      c.is(0.5) ? at.start() : Math.max(at.start(), pos - 3),
      pos
    );
    tr.delete(from, pos);
  },
  change(c, tr) {
    const pos = inText(c, tr.doc);
    if (pos === undefined) return;
    tr.insertText(
      c.is(0.5) ? c.pick(KEYBOARD) : prose(c),
      pos,
      randomPosition(c, tr.doc, pos, tr.doc.resolve(pos).end())
    );
  },
  cut: (c, tr) => tr.deleteRange(...randomRange(c, tr.doc)),
  paste: (c, tr) =>
    tr.replaceRange(
      ...randomRange(c, tr.doc),
      randomSlice(c, gradedDocument(c))
    ),
  split(c, tr) {
    const pos = inText(c, tr.doc);
    if (pos !== undefined) tr.split(pos);
  },
  insert: (c, tr) => tr.insert(0, block(c)),
  mark(c, tr) {
    const [from, to] = randomRange(c, tr.doc);
    const type = marks[c.pick(['strong', 'code', 'em'])];
    if (c.is(0.5)) tr.addMark(from, to, type.create());
    else tr.removeMark(from, to, type);
  },
  language(c, tr) {
    const found = [];
    tr.doc.descendants(
      (node, pos) => void (node.type.name === 'code_block' && found.push(pos))
    );
    if (!found.length) return;
    const pos = c.pick(found);
    const attrs = attributes.code_block(c);
    // Nobody can choose the language that it has. That would make a new block with the same data, which the original reads
    // once more when the settings change, although it knows the text.
    if (attrs.info !== tr.doc.nodeAt(pos).attrs.info)
      tr.setNodeMarkup(pos, undefined, attrs);
  },
};
const KINDS = [
  'type',
  'type',
  'type',
  'type',
  'erase',
  'erase',
  'change',
  ...Object.keys(EDITS),
];
/** A place in some text, if there is any. */
function inText(c, doc) {
  const found = [];
  doc.descendants(
    (node, pos) =>
      void (
        node.isTextblock && found.push([pos + 1, pos + 1 + node.content.size])
      )
  );
  return found.length ? randomPosition(c, doc, ...c.pick(found)) : undefined;
}
/** Makes one random edit. What can't be done here changes nothing. */
export function randomEdit(c, tr, kind = c.pick(KINDS)) {
  const { length } = tr.steps;
  try {
    EDITS[kind](c, tr);
    tr.doc.check();
  } catch {
    while (tr.steps.length > length)
      tr.doc = (tr.steps.pop(), tr.mapping.maps.pop(), tr.docs.pop());
    tr.mapping.to = length;
  }
  return kind;
}
export const transaction = (doc) => state.EditorState.create({ doc }).tr;

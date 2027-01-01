// Random edits, made with the original's editor.
import { lists, schema, transform } from '../../doc/test/original.mjs';
import { randomPosition } from '../../doc/test/random.mjs';

const { marks, nodes } = schema;
const TEXTS = [
  'a',
  'b',
  ' ',
  'word',
  'two words',
  'é',
  '🦊',
  '漢字',
  '\t',
  '',
  '.',
];
// Text that Google Docs would leave out without a word.
const DROPPED = ['\u0001', '\uE000'];

/** The blocks of text with their positions. */
function textblocks(doc) {
  const found = [];
  doc.descendants(
    (node, pos) =>
      void (
        node.isTextblock &&
        found.push({
          node,
          pos,
          from: pos + 1,
          to: pos + 1 + node.content.size,
        })
      )
  );
  return found;
}
/** A position in a block that isn't inside a character. */
const place = (c, { node, from }) => from + randomPosition(c, node);
const range = (c, block) =>
  [place(c, block), place(c, block)].sort((a, b) => a - b);

const mark = (c) =>
  c.pick([
    () => marks.strong.create(),
    () => marks.em.create(),
    () => marks.underline.create(),
    () => marks.strike.create(),
    () => marks.font_size.create({ pt: c.pick([8, 11, 13.5]) }),
    () => marks.link.create({ href: c.pick(['https://a.b', 'https://c.d']) }),
  ])();

const EDITS = {
  write(c, tr, block) {
    const text = Array.from({ length: 1 + c.below(3) }, () =>
      c.pick(TEXTS)
    ).join('');
    const at = place(c, block);
    if (text)
      tr.insert(
        at,
        schema.text(text, c.is(0.7) ? tr.doc.resolve(at).marks() : [mark(c)])
      );
  },
  remove(c, tr, block) {
    const [from, to] = range(c, block);
    if (from < to) tr.delete(from, to);
  },
  rewrite(c, tr, block) {
    const [from, to] = range(c, block);
    const text = c.pick(TEXTS) + c.pick(TEXTS);
    if (from < to && text)
      tr.replaceWith(from, to, schema.text(text, tr.doc.resolve(to).marks()));
  },
  format(c, tr, block) {
    const [from, to] = range(c, block);
    if (from === to) return;
    const chosen = mark(c);
    if (c.is(0.6)) tr.addMark(from, to, chosen);
    else tr.removeMark(from, to, chosen.type);
  },
  clear: (c, tr, block) =>
    block.to > block.from && tr.removeMark(...range(c, block)),
  kind(c, tr, block) {
    const type = c.pick([nodes.paragraph, nodes.heading, nodes.title]);
    tr.setBlockType(
      block.from,
      block.from,
      type,
      type === nodes.heading ? { level: 1 + c.below(6) } : null
    );
  },
  split(c, tr, block) {
    const at = place(c, block);
    const depth = tr.doc.resolve(at).node(-1).type === nodes.list_item ? 2 : 1;
    if (transform.canSplit(tr.doc, at, depth)) tr.split(at, depth);
  },
  join(c, tr, block) {
    const at = block.pos;
    if (at && transform.canJoin(tr.doc, at)) tr.join(at);
  },
  list(c, tr, block) {
    const type = c.pick([nodes.bullet_list, nodes.ordered_list]);
    const last = c.is(0.5) ? c.pick(textblocks(tr.doc)) : block;
    const [a, b] = [
      tr.doc.resolve(Math.min(block.from, last.from)),
      tr.doc.resolve(Math.max(block.from, last.from)),
    ];
    const around = a.blockRange(b);
    if (around) lists.wrapRangeInList(tr, around, type);
  },
  lift(c, tr, block) {
    const around = tr.doc.resolve(block.from).blockRange();
    const target = around && transform.liftTarget(around);
    if (target != null) tr.lift(around, target);
  },
  add: (c, tr, block) =>
    tr.insert(
      c.pick([block.pos, block.pos + block.node.nodeSize]),
      nodes.paragraph.create(null, c.is(0.5) ? schema.text('new') : null)
    ),
  drop: (c, tr, block) => tr.delete(block.pos, block.pos + block.node.nodeSize),
};
/** What Google Docs has nothing for. */
const ODD = {
  character: (c, tr, block) => tr.insertText(c.pick(DROPPED), place(c, block)),
  code: (c, tr, block) => tr.addMark(...range(c, block), marks.code.create()),
  breaks: (c, tr, block) =>
    tr.insert(place(c, block), nodes.hard_break.create()),
  rule: (c, tr, block) => tr.insert(block.pos, nodes.horizontal_rule.create()),
  link: (c, tr, block) =>
    tr.addMark(
      ...range(c, block),
      marks.link.create({ href: c.pick(['#a', 'https://a.b']), title: 't' })
    ),
  quote: (c, tr, block) => {
    const around = tr.doc.resolve(block.from).blockRange();
    const wrapping = around && transform.findWrapping(around, nodes.blockquote);
    if (wrapping) tr.wrap(around, wrapping);
  },
};

/** The document after some edits. `odd` is how many of them Google can't take. */
export function randomEdits(
  c,
  doc,
  { count = 1 + c.below(4), odd = 0.03, kinds = Object.keys(EDITS) } = {}
) {
  let result = doc;
  for (let i = 0; i < count; i++) {
    const tr = new transform.Transform(result);
    const edit = c.is(odd) ? c.pick(Object.values(ODD)) : EDITS[c.pick(kinds)];
    try {
      edit(c, tr, c.pick(textblocks(result)));
      tr.doc.check();
    } catch {
      // The edit isn't possible there.
      continue;
    }
    result = tr.doc;
  }
  return result;
}
export const TYPING = ['write', 'write', 'remove', 'rewrite', 'format'];

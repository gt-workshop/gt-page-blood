// What somebody writes: documents, and changes to them.
import { schema } from '../../../../doc/test/original.mjs';
import { below, maybe, pick, prose } from '../../../../pangram/test/texts.mjs';

const { doc, title, paragraph, heading, code_block } = schema.nodes;
const { strong, code } = schema.marks;

const plain = (words) => {
  const text = prose(words);
  return text ? [schema.text(text)] : [];
};
const marked = (words) =>
  plain(words).map((text) =>
    maybe(8) ? text.mark([pick([strong, code]).create()]) : text
  );

/** A short document, or one that is long enough that only a part of it is checked again. */
export function someDocument() {
  const isLong = maybe(2);
  const blocks = Array.from({ length: isLong ? 12 + below(8) : below(5) }, () =>
    someBlock(isLong)
  );
  return doc.create({ format: 'page' }, [
    title.create(null, marked(below(4))),
    ...(blocks.length ? blocks : [paragraph.create()]),
  ]);
}
function someBlock(isLong) {
  if (maybe(12)) return code_block.create({ info: 'js' }, plain(below(9)));
  if (maybe(9)) return heading.create({ level: 2 }, marked(below(6)));
  const words = isLong ? 30 + below(60) : below(30);
  return paragraph.create(null, [...marked(words), ...marked(below(3))]);
}

/** Changes a document in one place. */
export function someEdit({ tr }) {
  const places = [];
  tr.doc.descendants((node, pos) => {
    if (node.isTextblock) places.push([pos + 1, pos + 1 + node.content.size]);
  });
  const [from, end] = pick(places);
  const at = from + below(end - from + 1);
  const to = Math.min(end, at + below(30));
  const kind = pick(['type', 'type', 'type', 'erase', 'mark', 'split']);
  if (kind === 'type') tr.insertText(prose(1 + below(pick([1, 1, 20]))), at);
  else if (kind === 'erase') tr.delete(at, to);
  else if (kind === 'split') tr.split(at);
  else if (at < to) tr.addMark(at, to, pick([strong, code]).create());
  return tr;
}

// What somebody writes: documents, and changes to them.
import { schema } from '../../../../doc/test/original.mjs';
import { randomPosition } from '../../../../doc/test/random.mjs';
import {
  gradedDocument,
  randomEdit,
  sentence,
} from '../../../../grading/test/documents.mjs';
import { below, maybe, pick, prose } from '../../../../pangram/test/texts.mjs';

const { doc, title, paragraph, heading, code_block } = schema.nodes;
const { strong, code } = schema.marks;

/** Chance, as the other tests of documents want it. */
const chance = { below, pick, is: (share) => below(1e6) < share * 1e6 };

const plain = (words) => {
  const text = prose(words);
  return text ? [schema.text(text)] : [];
};
const marked = (words) =>
  plain(words).map((text) =>
    maybe(8) ? text.mark([pick([strong, code]).create()]) : text
  );

/** A short document, or one that is long enough that only a part of it is checked again. Now and then there is anything in it. */
export function someDocument() {
  if (maybe(5)) return gradedDocument(chance);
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
  // Our own checks find something in some of them right at the start.
  const first = maybe(3) ? [schema.text(`${sentence(chance)} `)] : [];
  return paragraph.create(null, [
    ...first,
    ...marked(words),
    ...marked(below(3)),
  ]);
}

/** Changes a document, mostly in one place. Now and then somebody erases all of it. */
export function someEdit({ tr }) {
  if (maybe(20)) return tr.delete(0, tr.doc.content.size);
  const places = [];
  tr.doc.descendants((node, pos) => {
    if (node.isTextblock) places.push([pos + 1, pos + 1 + node.content.size]);
  });
  if (maybe(5) || !places.length) {
    randomEdit(chance, tr);
    return tr;
  }
  const [from, end] = pick(places);
  const at = randomPosition(chance, tr.doc, from, end);
  const to = randomPosition(chance, tr.doc, at, Math.min(end, at + 30));
  const kind = pick(['type', 'type', 'type', 'erase', 'mark', 'split']);
  if (kind === 'type') tr.insertText(prose(1 + below(pick([1, 1, 20]))), at);
  else if (kind === 'erase') tr.delete(at, to);
  else if (kind === 'split') tr.split(at);
  else if (at < to) tr.addMark(at, to, pick([strong, code]).create());
  return tr;
}

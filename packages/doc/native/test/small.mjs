// Small paragraphs made up at random, with a place or a part of them selected. What a key does to a text mostly depends on what
// is right beside that.

const WORDS = ['ab', 'a b ', ' cd', 'x', 'one two'];
/** The end of a line is a space where ProseMirror has read a text again. */
const LINES = ['ab\n', '\n', 'a\nb', '\ncd', 'a \n b\n'];
/** Those that are all of a link or a comment, which never are just the end of a line. */
const PARTS = ['ab', 'a b', 'a\nb'];
const mark = (type, attrs) => ({ type, ...(attrs && { attrs }) });
const STRONG = mark('strong');
const LINK = mark('link', { href: 'https://a.b/', title: null });
/** The app refuses this address, so that it isn't a link in its page. */
const NO_LINK = mark('link', { href: '#c', title: null });
const INSERTED = mark('google_insert', { id: '1' });

const text =
  (texts, ...marks) =>
  (c) => ({
    type: 'text',
    text: c.pick(texts),
    ...(marks.length && { marks }),
  });
const lineBreak = () => ({ type: 'hard_break' });
const picture = () => ({ type: 'google_image', attrs: { src: 'g' } });
const component = (c) => ({
  type: 'mdx_span',
  attrs: { name: 'B', open: '<B>', close: '</B>' },
  content: [text(['ab', 'a b', 'x'])(c)],
});

/** What a paragraph has, and some of it more often. */
const TEXTS = [
  ...[text(WORDS), text(WORDS), text(LINES), text(LINES)],
  ...[text(WORDS, STRONG), text(LINES, STRONG)],
  ...[text(PARTS, mark('code')), text(PARTS, mark('strike'))],
  ...[text(PARTS, LINK), text(PARTS, LINK, STRONG)],
  ...[text(PARTS, NO_LINK), text(PARTS, INSERTED)],
  lineBreak,
];
const OBJECTS = [
  ...[text(WORDS), text(LINES), text(WORDS, STRONG), text(PARTS, LINK)],
  ...[lineBreak, picture, component, component],
];

const marksOf = ({ marks }) => JSON.stringify(marks);
/** A paragraph, where no two texts beside each other have the same marks. */
function paragraph(c, kinds) {
  const content = [];
  for (let number = 1 + c.below(4); number > 0; number--) {
    const [last, next] = [content.at(-1), c.pick(kinds)(c)];
    if (last?.text && next.text && marksOf(last) === marksOf(next))
      last.text += next.text;
    else content.push(next);
  }
  return { type: 'paragraph', content };
}
const sizeOf = ({ type, text, content }) => {
  if (text) return text.length;
  const inside = (content ?? []).reduce((sum, node) => sum + sizeOf(node), 0);
  return /^(hard_break|google_image)$/.test(type) ? 1 : inside + 2;
};

/** Two of them, what is selected, which mostly is in the first, and where decorations are. */
export function smallDocument(c, hasObjects) {
  const kinds = hasObjects ? OBJECTS : TEXTS;
  const content = [paragraph(c, kinds), paragraph(c, kinds)];
  const [first, second] = content.map(sizeOf);
  const place = () => 1 + c.below(first - 1);
  const anchor = place();
  const isFar = c.is(0.2);
  const other = isFar ? 1 + c.below(first + second - 1) : place();
  const head = c.is(0.5) ? anchor : other;
  const decorated = c
    .some(4, () => [place(), place()].sort((a, b) => a - b))
    .filter(([from, to]) => from < to)
    .map(([from, to]) => ({ from, to }));
  return {
    doc: { type: 'doc', content },
    selection: { type: 'text', anchor, head },
    decorated,
  };
}

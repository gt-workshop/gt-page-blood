// Random documents with texts that are long enough for lines to break.
import { Fragment } from 'prosemirror-model';
import { schema } from 'app/editor/schema.ts';

const WORDS = [
  'a',
  'long',
  'line',
  'of',
  'words',
  'don’t',
  '漢字',
  'x.y',
  '(12)',
  '3,5',
  '—',
  'incomprehensibilities',
  '👩‍💻',
  // Here only a dictionary knows where a word ends. Where Khmer has a letter below another one, or Burmese a vowel around one,
  // Chrome's cursor can come to a stop inside of what is one character for Unicode and for ours, so these words have none.
  '我们在学校学习中文，',
  'コンピューターゲームを買いました。',
  'ภาษาไทยเป็นภาษาที่สวยงาม',
  'ຂ້ອຍຮຽນພາສາລາວຢູ່ໂຮງຮຽນ',
  'យើងរៀនភាសានៅសាលា',
  'မြန်မာစာကိုသင်ယူနေပါသည်။',
];
/** The same document with line ends in the place of some spaces, as in files that somebody has written in lines. */
export function withLines(c, node) {
  if (node.isText) {
    const text = node.text.replaceAll(' ', () => (c.is(0.2) ? '\n' : ' '));
    return schema.text(text, node.marks);
  }
  const inside = [];
  node.forEach((child) => inside.push(withLines(c, child)));
  return node.copy(Fragment.from(inside));
}
/** Chrome does odd things beside this that nobody needs, so it is only there if RARE asks for it. */
const isRare = (node) => node.type.name === 'google_object';
/** What is only in documents of Google, and what is only in those with components. */
const isFromOthers = (node, format) =>
  (format === 'mdx' ? /^google_/ : /^mdx_/).test(node.type.name);
/**
 * The same document with longer texts, so that lines break, with pictures that the editor shows, and with nothing that a
 * document of its format can't have.
 */
export function longer(c, node, hasRare, format = node.attrs.format) {
  // It asks no server for one, and Chrome takes a picture that it can't show for a text.
  if (node.type.name === 'image')
    return node.type.create({ ...node.attrs, src: '/landscape.svg' });
  if (node.isText) {
    if (c.is(0.5)) return node;
    const words = Array.from({ length: 1 + c.below(25) }, () =>
      c.pick(c.is(0.6) ? WORDS.slice(0, 5) : WORDS)
    );
    return schema.text(words.join(' ') + c.pick(['', ' ', '  ']), node.marks);
  }
  const inside = [];
  node.forEach((child) => {
    if (isFromOthers(child, format) || (isRare(child) && !hasRare)) return;
    inside.push(longer(c, child, hasRare, format));
  });
  const content = Fragment.from(inside);
  return node.type.validContent(content) ? node.copy(content) : node;
}

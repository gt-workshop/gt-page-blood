// HTML as text with every kind of mistake, as ours and Chrome read it.
import { equal } from './equal.mjs';
import { fromProgram } from './programs.mjs';
import { nodesIn, written } from './tree.mjs';

// Without `search`, which the standard has among the special elements and Chrome doesn't.
const TAGS = [
  'p',
  'p',
  'div',
  'div',
  'span',
  'b',
  'b',
  'i',
  'a',
  'a',
  'u',
  'em',
  'strong',
  'code',
  'font',
  'nobr',
  'table',
  'table',
  'tr',
  'td',
  'th',
  'tbody',
  'thead',
  'tfoot',
  'caption',
  'colgroup',
  'col',
  'ul',
  'ol',
  'li',
  'li',
  'dl',
  'dd',
  'dt',
  'h1',
  'h2',
  'address',
  'blockquote',
  'section',
  'center',
  'pre',
  'listing',
  'hr',
  'br',
  'img',
  'image',
  'input',
  'wbr',
  'select',
  'option',
  'optgroup',
  'form',
  'button',
  'textarea',
  'label',
  'fieldset',
  'template',
  'object',
  'applet',
  'marquee',
  'svg',
  'math',
  'foreignObject',
  'desc',
  'title',
  'g',
  'path',
  'mi',
  'mtext',
  'annotation-xml',
  'mglyph',
  'malignmark',
  'ruby',
  'rb',
  'rt',
  'rp',
  'rtc',
  'style',
  'script',
  'noscript',
  'xmp',
  'iframe',
  'noembed',
  'noframes',
  'plaintext',
  'html',
  'head',
  'body',
  'frameset',
  'frame',
  'meta',
  'link',
  'base',
  'param',
  'source',
  'keygen',
  'embed',
  'o:p',
  'x-y',
  'details',
  'summary',
  'menu',
  'dialog',
  'video',
  'canvas',
  'sub',
  'small',
  'st1:place',
  'sarcasm',
];
const ATTRIBUTES = [
  '',
  '',
  '',
  '',
  '',
  ' a=1',
  ' a=2',
  ' a',
  ' b',
  ' a=1 b',
  ' b a=1',
  ' type=hidden',
  ' type="HIDDEN"',
  ' type=text',
  ' color=red',
  ' size',
  ' encoding=text/html',
  ' encoding="application/XHTML+xml"',
  ' href="/a?b=1&amp;c=2&copy=3"',
  " class='x y'",
  '/',
  ' /',
  ' a/',
  ' a=/',
  ' A=1 a=2',
  ' "x',
  ' =a',
  ' a="<b>"',
  " a='>'",
  ' a = 1',
  '\n\ta\f=\r\n"1"',
  ' a=`1 2`',
  ' \u00e9="\u{1f600}"',
  ' a="1"b=2',
];
const TEXTS = [
  'x',
  'y',
  'some words',
  ' ',
  ' ',
  '\n',
  '\n\n',
  '\nz',
  ' \t\f',
  '\r\n',
  '\r',
  'a\r\nb\rc',
  '\0',
  'a\0b',
  ' \0 ',
  '\u00a0',
  '\u00e9\u{1f600}',
  '<',
  '<3',
  'a < b',
  '&',
  '&amp;',
  '&lt;b&gt;',
  '&nbsp;',
  '&ampx',
  '&amp',
  '&notit;',
  '&notin;',
  '&copy',
  '&copy=',
  '&#38;',
  '&#x26',
  '&#x26;',
  '&#128;',
  '&#150;x',
  '&#0;',
  '&#xD800;',
  '&#x110000;',
  '&#99999999999999;',
  '&#;',
  '&#x;',
  '&#xg',
  '&nosuch;',
  '&NotEqualTilde;',
  '&ngE;',
  '&Aacute',
  '&AMP',
  '&aMp;',
  '&#13;',
  '&#1;',
];
const OTHERS = [
  '<!-- c -->',
  '<!---->',
  '<!-->',
  '<!--->',
  '<!--a--!>',
  '<!--a--b-->',
  '<!--a',
  '<!--[if gte mso 9]><xml>x</xml><![endif]-->',
  '<![if !supportLists]>',
  '<![endif]>',
  '<!doctype html>',
  '<!DOCTYPE',
  '<!>',
  '<!x>',
  '<?xml version="1.0"?>',
  '<?xml:namespace prefix = o />',
  '<?a b?>',
  '<?',
  '</>',
  '</ x>',
  '</1>',
  '</',
  '<',
  '<1>',
  '<![CDATA[a<b>&amp;]]>',
  '<![CDATA[x',
  ']]>',
  '<a',
  '<b a="',
  '</p',
  '</p a="1">',
  '<p/>',
  '<br/>x',
  '</br>',
  '<P>',
  '</DIV>',
  '<!--<script>-->',
  '<script><!--<script>a</script>b--></script>',
  '<style>a</styles></style >',
  '</script>',
  '</style>',
];

/** Tags in any order. Few kinds of them make more of their mistakes meet. */
function soup(c) {
  const tags = c.is(0.8) ? c.some(() => c.pick(TAGS), 2, 0.75) : TAGS;
  const piece = () => {
    const way = c.next();
    if (way < 0.45)
      return `<${c.pick(tags)}${c.is(0.3) ? c.pick(ATTRIBUTES) : ''}>`;
    if (way < 0.72) return `</${c.pick(tags)}>`;
    if (way < 0.94) return c.pick(TEXTS);
    return c.pick(OTHERS);
  };
  return c.some(piece, 1, c.pick([0.7, 0.9, 0.95])).join('');
}
/** Characters that mean something in HTML, in any order. */
function crumbs(c) {
  const PARTS = [
    '<',
    '<',
    '>',
    '>',
    '/',
    '!',
    '-',
    '--',
    '?',
    '=',
    '"',
    "'",
    '&',
    ';',
    '#',
    'x',
    'a',
    'b',
    'p',
    ' ',
    '\n',
    '\0',
    '[',
    ']',
    'amp',
    'lt',
    '1',
    '9',
    'script',
    'title',
    'style',
    'svg',
    'CDATA',
  ];
  return c.some(() => c.pick(PARTS), 1, 0.93).join('');
}
function randomHtml(c) {
  const way = c.next();
  if (way < 0.1) return fromProgram(c);
  if (way < 0.8) return soup(c);
  if (way < 0.995) return crumbs(c);
  // Many open elements in each other.
  return `<${c.pick(TAGS)}>`.repeat(500 + c.below(20)) + soup(c);
}

const AROUND = [
  'body',
  'body',
  'body',
  'div',
  'template',
  'template',
  'table',
  'tbody',
  'tr',
  'td',
  'caption',
  'colgroup',
  'p',
  'b',
];

/** The nodes as our code gives them. Instructions such as `<?a b?>` are comments there. */
function listed(element, name) {
  const nodes = nodesIn(element);
  const list = written(nodes);
  list[0] = [0, 'element', name, []];
  nodes.forEach((node, i) => {
    if (node.nodeType === 7) list[i][2] = '?';
  });
  return list;
}
const withoutInstructions = (json) =>
  json.replace(/"comment","\?(?:[^"\\]|\\.)*"/g, '"comment","?"');

/** Takes out of HTML what Chrome doesn't read as the standard says. */
function withoutDeviations(html, around, isAtEnd) {
  // A zero after a `<` that is text, or before a line break that doesn't count.
  html = html.replace(/<\0+/g, '<').replace(/\0+(?=[\r\n])/g, '');
  // Nothing is left of an instruction that the text ends in, where ours has a comment.
  html = html.replace(/<\?[^>]*$/, '');
  // Ours drops a doctype without looking at what is around it.
  html = html.replace(/<!doctype[^>]*(?:>|$)/gi, (found) =>
    /<(?:pre|listing)/i.test(html) ? '' : found
  );
  // These don't leave it open what a template is for.
  if (/template/i.test(around + html))
    html = html.replace(/<(?:base|noframes|title)/gi, '<meta');
  // Simple HTML is read in a faster way, which has mistakes of its own. It stops at elements that it doesn't know.
  return isAtEnd || around === 'template'
    ? `${html}<x-y>`
    : `<x-y></x-y>${html}`;
}
/** What Chrome reads in an element. As a whole page, the same is in its body. */
function contentOf(html, around, isPage) {
  if (isPage)
    return new DOMParser().parseFromString(
      `<!doctype html><body>${html}`,
      'text/html'
    ).body;
  const element = document.implementation
    .createHTMLDocument('')
    .createElement(around);
  element.innerHTML = html;
  return element.content ?? element;
}
/** The nodes that Chrome reads, or nothing when it has something that Chrome ends at the wrong place. */
export function chrome(html, around, isPage = false) {
  const content = contentOf(html, around, isPage);
  // The end of a form can also end one around it, and a `foreignObject` outside of a picture stays open.
  return content.querySelector('form form, foreignobject')
    ? undefined
    : listed(content, around);
}
export function parse(c, ask) {
  const around = c.pick(AROUND);
  const html = withoutDeviations(randomHtml(c), around, c.is(0.5));
  // A page has elements that a fragment doesn't have, and so fewer others can be in each other.
  const isPage =
    around === 'body' &&
    c.is(0.5) &&
    !/<\/?(?:html|head|body|frameset)|(<[^>]+>)\1{400}/i.test(html);
  const expected = chrome(html, around, isPage);
  if (!expected) return;
  const ours = withoutInstructions(ask({ ask: 'parse', html, around }));
  equal(ours, withoutInstructions(JSON.stringify(expected)), {
    around,
    isPage,
    html,
  });
}

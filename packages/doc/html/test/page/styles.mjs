// Styles of elements, as ours and Chrome read them.
import { equal } from './equal.mjs';

const NAMES = [
  'font-style',
  'font-weight',
  'font-size',
  'font',
  'text-decoration',
  'text-decoration-line',
  'text-decoration-style',
  'text-decoration-color',
  'text-decoration-thickness',
  'white-space',
  'white-space-collapse',
  'text-wrap-mode',
  'text-wrap',
  'all',
  'color',
  'mso-font-width',
  '--own',
  'FONT-WEIGHT',
  'font\\-size',
  'f\\6f nt-size',
  '*font-size',
];
const VALUES = {
  'font-style': [
    'italic',
    'normal',
    'oblique',
    'oblique 10deg',
    'oblique 0rad',
    'oblique 100deg',
    'oblique .2turn',
    'oblique 0',
    'oblique calc(1deg)',
  ],
  'font-weight': [
    'bold',
    'bolder',
    'lighter',
    'normal',
    '400',
    '700',
    '500',
    '499',
    '+700',
    '7e2',
    '700.0',
    '1000',
    '1001',
    '0',
    '550.5',
    'calc(700)',
    '700px',
    'bold 1',
    'b\\6f ld',
    'bold\\ bolder',
  ],
  'font-size': [
    '12pt',
    '12px',
    '16px',
    '10.5pt',
    '.5pt',
    '0',
    '12',
    '1e1px',
    '-1px',
    '12.34565pt',
    '100.0625pt',
    '400pt',
    '401pt',
    '533px',
    '533.34px',
    '1in',
    '2em',
    '120%',
    'large',
    'XX-Large',
    'calc(1px + 1pt)',
    '12 pt',
    '12p\\74',
    '12pt\\9',
    '12\\70 x',
    '12px\\ pt',
    '120\\%',
    'var(\\--)',
    'calc\\ min(1px)',
    '1.pt',
    '99999pt',
    '12foo',
  ],
  font: [
    'var(--pre)',
    '12px Arial',
    'italic bold 12px/1.5 Arial, sans-serif',
    '700 13.3px "A B"',
    '12px',
    'caption',
    '12px/normal a b',
    'small-caps condensed 12pt x',
    'normal normal normal normal 1em x',
    'normal normal normal normal normal 1em x',
    '12px/-1 a',
    '12px "a" b',
    '12px inherit',
    '12px a, unset',
    '12px a, serif b',
    '12px system-ui, a',
    '12px initial a',
    'oblique 5deg bold 12px a',
    'oblique bold 12px a',
    '12px/ 2 a',
    '12px a,',
    'large a',
    '400 12px a',
    'menu',
    '12px var(--f)',
  ],
  'text-decoration': [
    'underline',
    'none',
    'underline solid',
    'underline red',
    'underline overline',
    'overline underline',
    'UNDERLINE',
    'underline dotted',
    'underline auto',
    'underline 2px',
    'underline currentcolor',
    'solid',
    'line-through',
    'underline #0563c1',
    'underline #12',
    'underline rgb(1, 2, 3)',
    'underline none',
    'underline underline',
    'blink',
    'underline from-font wavy',
    'spelling-error',
    'underline calc(1px)',
    'auto auto',
    'red overline underline',
    'underline windowtext',
    'reds underline',
  ],
  'text-decoration-line': [
    'underline',
    'none',
    'underline overline',
    'overline',
    'none underline',
    'grammar-error',
  ],
  'text-decoration-style': ['solid', 'dotted', 'wavy', 'solid solid', 'single'],
  'text-decoration-color': [
    'currentcolor',
    'red',
    '#123',
    'transparent',
    'rgb(1 2 3)',
    '#12345',
    'red red',
    '#\\61 bc',
    'red\\ blue',
  ],
  'text-decoration-thickness': [
    'auto',
    'from-font',
    '1px',
    '-1px',
    '10%',
    '1',
    '0',
    'auto auto',
  ],
  'white-space': [
    'pre',
    'pre-wrap',
    'pre-line',
    'normal',
    'nowrap',
    'break-spaces',
    'preserve',
    'collapse',
    'preserve nowrap',
    'nowrap preserve',
    'wrap',
    'preserve-breaks nowrap',
    'wrap wrap',
    '-moz-pre-wrap',
    'preserve-spaces',
    'pre nowrap',
    'pre var(--x)',
    'pre\\ pre-wrap',
    'var(--pre)',
    'wrap[ env(x)',
  ],
  'white-space-collapse': [
    'preserve',
    'collapse',
    'preserve-breaks',
    'break-spaces',
    'pre',
  ],
  'text-wrap-mode': ['wrap', 'nowrap', 'balance'],
  'text-wrap': [
    'wrap',
    'nowrap',
    'balance',
    'nowrap balance',
    'pretty wrap',
    'stable',
    'wrap nowrap',
    'auto',
  ],
};
const WIDE = [
  'inherit',
  'initial',
  'unset',
  'revert',
  'revert-layer',
  'var(--x)',
  'env(a, b)',
  'Initial',
  '',
];
const ODD = [
  '{',
  '}',
  '(',
  ')',
  '[',
  ']',
  '"',
  "'",
  '\\',
  '/*',
  '*/',
  '/* ; */',
  ';',
  ':',
  '<!--',
  '-->',
  '@media x',
  '@x;',
  '{}',
  'url(a;b)',
  'url("a',
  'url( a b',
  '!',
  '!important',
  '\n',
  ' ',
  ',',
  '#a',
  '12',
  '12pt',
];
const GAPS = ['', ' ', ' ', ' ', '\n', '/**/', '  '];

function declaration(c) {
  const name = c.pick(NAMES);
  const known = VALUES[name.toLowerCase()] ?? VALUES['font-size'];
  // We don't see whether a function gives what its place needs.
  const others = VALUES[c.pick(Object.keys(VALUES))].filter(
    (value) => !value.includes('(')
  );
  const value = c.is(0.8)
    ? c.pick(known)
    : c.is(0.6)
      ? c.pick(WIDE)
      : c.pick(others);
  const important = c.is(0.1)
    ? c.pick(['!important', ' ! IMPORTANT', '!important x', '! import'])
    : '';
  return `${name}${c.pick(GAPS)}:${c.pick(GAPS)}${value}${c.pick(GAPS)}${important}`;
}
/** What is inside of a function such as `calc` isn't read. */
const isRead = (css) => !/(calc|rgb|env)\(/.test(css);
export function randomStyle(c) {
  let css = c
    .some(() => declaration(c), 1, 0.6)
    .join(c.pick([';', '; ', ';;', ' ;\n']));
  while (c.is(0.15) && isRead(css)) {
    const at = c.below(css.length + 1);
    css = css.slice(0, at) + c.pick(ODD) + css.slice(at);
  }
  // By the standard a `{` has to be alone in a value. Chrome overlooks a variable that is right beside it.
  if (/\b(var|env)\(/.test(css)) css = css.replace(/[{}]/g, '');
  // Chrome itself is of two minds about the importance of what `all` sets.
  if (/\ball\b/.test(css)) css = css.replace(/important/gi, 'color');
  // Any character can also be written as its number.
  while (c.is(0.1) && isRead(css)) {
    const at = c.below(css.length);
    const number = css.charCodeAt(at).toString(16);
    css = `${css.slice(0, at)}\\${number} ${css.slice(at + 1)}`;
  }
  return css;
}

/** What the rules of the original can see of a style. */
function seen(style) {
  const value = (name) => style.getPropertyValue(name);
  const slant = value('font-style');
  const weight = value('font-weight');
  const size = value('font-size');
  const number = /^(\d+(?:\.\d+)?)(pt|px)$/i.exec(size);
  return JSON.stringify([
    slant === 'italic' || slant === 'normal' ? slant : '',
    /^(normal|400|bold(er)?|[5-9]\d{2,})$/.test(weight) ? weight : '',
    number && number[1] < 1000 ? size : '',
    value('text-decoration') === 'underline',
    /pre/.test(style.whiteSpace),
  ]);
}
/** The same of our answer, where a value that no rule looks for can have any other text. */
function kept(answer) {
  const [slant, weight, size, ...rest] = JSON.parse(answer);
  return JSON.stringify([
    slant === 'italic' || slant === 'normal' ? slant : '',
    /^(normal|400|bold(er)?|[5-9]\d{2,})$/.test(weight) ? weight : '',
    /^(\d+(?:\.\d+)?)(pt|px)$/i.test(size) ? size : '',
    ...rest,
  ]);
}

/** A style, and one that is added to it as the original adds what a sheet says. */
export function styles(c, ask) {
  const element = document.createElement('span');
  const css = [randomStyle(c)];
  element.setAttribute('style', css[0]);
  equal(kept(ask({ ask: 'style', css })), seen(element.style), css);
}

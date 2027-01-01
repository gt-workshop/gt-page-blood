// Random style sheets, for elements with names, classes and other attributes that random trees have.
import { randomStyle } from './styles.mjs';

const NAMES = [
  'p',
  'span',
  'b',
  'div',
  'li',
  'ul',
  'td',
  'tr',
  'h1',
  'a',
  '*',
  'SPAN',
  'body',
  'html',
  'i',
];
const SIMPLE = [
  '.doc-title',
  '.a',
  '.b',
  '#x',
  '[class]',
  '[style]',
  '[href^="https"]',
  '[title=t]',
  '[data-jsx]',
  '[class~="b"]',
  '[class|="doc"]',
  '[href$=org]',
  '[HREF*="EXAMPLE" i]',
  '[title=""]',
  '[href*=""]',
  '[start="1" s]',
  ':link',
  ':visited',
  ':first-child',
  ':last-child',
  ':not(.a)',
  ':not(p, [style])',
  ':is(p, li)',
  ':where(.a, :nope, b)',
  ':nth-child(2)',
  ':nth-child(odd)',
  ':nth-child(2n + 1)',
  ':nth-last-child(-n+2)',
  ':nth-of-type(even)',
  ':first-of-type',
  ':empty',
  ':hover',
  ':v\\69sited',
  ':root',
  ':any-link',
  '.Apple-converted-space',
  ':only-child',
  ':only-of-type',
  ':is(::before, li)',
  ':first-child:last-child',
];
/** Only at the end, because Chrome takes little else after them. */
const PARTS = ['::before', '::BEFORE', ':after', '::first-line'];
const WRONG = [
  ':nope',
  '::nope',
  '..a',
  '[',
  '[a=]',
  '#1',
  '>',
  ':not()',
  ':nth-child(x)',
  '[a=b c]',
  '.1',
  '[a b]',
  ':-moz-any-link',
  'p..a',
  ':not(::before)',
  '::before.a',
  '::after > b',
  '[a=b s]',
  ':visited\\ hover',
  '::before\\ after',
];
const BETWEEN = [' ', ' ', ' > ', '>', ' + ', '~', ' /* x */ ', '\n'];

const simple = (c) => (c.is(0.02) ? c.pick(WRONG) : c.pick(SIMPLE));
function compound(c) {
  const parts = c.some(() => simple(c), 0, 0.35);
  return (c.is(0.6) || !parts.length ? c.pick(NAMES) : '') + parts.join('');
}
const selector = (c) =>
  c
    .some(() => compound(c), 1, 0.4)
    .reduce((all, one) => all + c.pick(BETWEEN) + one) +
  (c.is(0.05) ? c.pick(PARTS) : '');
const rule = (c) =>
  `${c.some(() => selector(c), 1, 0.2).join(c.pick([',', ' , ']))}${c.pick(['', ' ', '\n'])}{${c.is(0.7) ? c.pick(['font-weight: bold', 'font-style: italic;', 'font-weight:700 !important', 'text-decoration: underline', 'font-size: 9pt', 'white-space: pre', 'font-weight: normal', 'font-weight: 400']) : randomStyle(c).replace(/[{}]/g, '')}}`;
const OTHER = [
  '@page Section1 { size: 8.5in 11.0in; }',
  '@media print { p { font-weight: bold } }',
  '@font-face { font-family: x }',
  '@import url("x.css");',
  '@list l0:level1 {mso-level-text:"%1\\.";}',
  '/* p { font-weight: bold } */',
];

export function randomSheet(c) {
  const rules = c
    .some(() => (c.is(0.85) ? rule(c) : c.pick(OTHER)), 1, 0.7)
    .join(c.pick(['', '\n']));
  const type = c.pick([
    '',
    '',
    ' type="text/css"',
    ' type="TEXT/CSS"',
    ' type="text/x"',
    ' media="print"',
  ]);
  return `<style${type}>${c.is(0.3) ? `<!--${rules}-->` : rules}</style>`;
}

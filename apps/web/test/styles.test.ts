/** Which rules a page gets. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inTwoSteps, trim } from '../build/styles.ts';

const kept = (css: string, markup: string) => trim(css, [markup]);

test('a page gets the rules that can match, and no others', () => {
  const markup = '<div class="a b" data-state="on"><p id="x">hi</p></div>';
  for (const selector of [
    '.a',
    '.a.b',
    '.a>p',
    'div p:hover',
    '#x',
    '[data-state]',
    '[data-state=on]',
    '.a:not(.c)',
    ':is(.c,.b)',
    'p::before',
    'body',
    '*',
  ])
    assert.notEqual(kept(`${selector}{color:red}`, markup), '', selector);
  for (const selector of [
    '.c',
    '.a .c',
    'span',
    '#y',
    '[data-other]',
    '[data-state=off]',
    ':is(.c,.d)',
    '.a:has(.c)',
  ])
    assert.equal(kept(`${selector}{color:red}`, markup), '', selector);
});

test('a rule keeps only the selectors that can match', () => {
  assert.equal(kept('.a,.c{color:red}', '<i class="a">'), '.a{color:red}');
});

test('what is left empty goes, and so do animations that nothing runs', () => {
  const css =
    '@media (width>1px){.c{color:red}}' +
    '@keyframes turn{to{rotate:1turn}}@keyframes fade{to{opacity:0}}' +
    '.a{animation:1s fade}.c{animation:1s turn}';
  const left = kept(css, '<i class="a">');
  assert.match(left, /@keyframes fade/);
  assert.doesNotMatch(left, /@media|turn/);
});

test('the rules for what a page shows first come before its body', () => {
  const font = '@font-face{font-family:A;src:url(/a)}';
  const rules = '.a{color:red}.b{color:#00f}';
  const { head, end } = inTwoSteps(font + rules, ['<i class="a">']);
  assert.equal(
    head,
    `<style>${font}</style><style data-first>.a{color:red}</style>`
  );
  assert.ok(end.includes(`>${rules}</script>`));
});

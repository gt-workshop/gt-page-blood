// What scenes find again and again, and how the tool tells it from something new.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { known } from '../known.mjs';

const picture = '  picture       9 pixels differ, from 1, 2 to 3, 4';
/** Whether it's known that a scene of chance says this after these steps. `more` is what else it has. */
const isKnownAfter = (did, said, { parts, ...scene } = {}) =>
  Boolean(
    known(scene, [
      { parts, said, recipe: did.map((one) => `a step      ${one}`) },
    ])
  );

test('what chance finds again and again is known, and nothing else', () => {
  const bar = (sign, top) =>
    `    ${sign} section.linkbar … style="left: 365.14px; top: ${top}px;"`;
  const scroll = (sign, top) =>
    `    ${sign} div.scroll-page (scrolled)="0, ${top}"`;
  const isKnown = (did, ...said) => isKnownAfter(did, said);

  const jumped = [picture, '  page  in div.app', scroll('-', 0)];
  const passive = 'anything: "Passive voice“were repaired”Cons';
  assert.ok(isKnown(['a note', 'anything'], ...jumped, scroll('+', 153)));
  assert.ok(isKnown([passive, 'type "a"'], ...jumped, scroll('+', 153)));
  assert.ok(!isKnown(['anything: "Close"'], ...jumped, scroll('+', 153)));
  assert.ok(!isKnown(['a note'], ...jumped, '    + p "Another text"'));
  assert.ok(!isKnown(['a note'], picture));

  // What a second click meets is somewhere else then.
  const twice = 'click twice at 70 % of the blocks, 60 % of its text';
  const elsewhere = [...jumped, scroll('+', 30), '    - body', '    + div'];
  assert.ok(isKnown([passive, twice], ...elsewhere));
  assert.ok(!isKnown([passive, twice.replace('twice ', '')], ...elsewhere));
  assert.ok(!isKnown([twice], ...elsewhere));

  const drag = 'drag what is marked to 76 % of the blocks, 60 % of its text';
  assert.ok(isKnown([drag], ...jumped, scroll('+', 153)));
  assert.ok(!isKnown([drag, 'type "a"'], ...jumped, scroll('+', 153)));

  assert.ok(isKnown(['type "a"'], picture, bar('-', 412.3), bar('+', 413.07)));
  assert.ok(!isKnown(['type "a"'], bar('-', 412.3), bar('+', 413.4)));
  assert.ok(!isKnown(['type "a"'], bar('-', 412.3)));
});

const on = (system) => ({ device: { system } });

test('a note that looks touched in the original is known, if nothing else differs', () => {
  const moment = (parts, ...said) => ({ parts, said: [picture, ...said] });
  const next = [
    '  - section.writing-notes > article.gt-passive.note',
    '  + main > section.writing-notes',
  ];
  const isKnown = (scene, ...moments) => Boolean(known(scene, moments));
  const highlighted = moment(['picture', 'pointed'], ...next);
  assert.ok(isKnown(on('iphone'), highlighted));
  assert.ok(isKnown(on('iphone'), highlighted, highlighted));
  assert.ok(!isKnown({}, highlighted));
  assert.ok(!isKnown(on('iphone'), moment(['page', 'pointed'], ...next)));
  assert.ok(!isKnown(on('iphone'), moment(['picture', 'pointed'], next[1])));
  // One moment that nobody knows is enough to report a scene.
  assert.ok(!isKnown(on('iphone'), highlighted, moment(['picture'])));
});

test('the font size during the first word is known with Android’s keyboard', () => {
  const field = (sign, more) =>
    `  ${sign} input aria-label="Font size" autocomplete="off"${more} role="combobox"`;
  const said = [
    picture,
    '  - button … disabled',
    '  + button … (nothing)',
    field('-', ' disabled'),
    field('+', ''),
    '  + StaticText "12"',
    '  + … 1 more lines',
  ];
  const isKnown = (scene, ...lines) =>
    Boolean(known(scene, [{ parts: ['picture', 'page'], said: lines }]));
  assert.ok(isKnown(on('android'), ...said));
  assert.ok(!isKnown(on('iphone'), ...said));
  assert.ok(!isKnown(on('android'), ...said, '  + p "Another text"'));
  assert.ok(!isKnown(on('android'), field('-', ''), field('+', ' disabled')));
});

test('an error of the original with Android’s keyboard is known, and one of ours isn’t', () => {
  const error = (sign) =>
    `  ${sign} uncaught: Failed to execute 'collapse' on 'Selection': The offset 5 is larger than the node's length (2).`;
  const isKnown = (...said) =>
    Boolean(known(on('android'), [{ parts: ['messages'], said }]));
  assert.ok(isKnown('  messages', error('-')));
  assert.ok(!isKnown('  messages', error('+')));
  assert.ok(!isKnown('  messages', error('-'), '  - uncaught: another one'));
  // A version that stopped has no lines with a sign.
  assert.ok(!isKnown('The new version stopped: no button'));
});

test('the cursor that Chrome leaves behind is known, as long as nobody has clicked', () => {
  const redo = 'the toolbar: "Redo (⇧⌘Z)"';
  const click = 'click at 20 % of the blocks, 10 % of its text';
  const isKnown = (did, said, parts = ['picture']) =>
    isKnownAfter(did, said, { parts });
  assert.ok(isKnown(['type "a"', 'press Mod+z 3 times', redo], [picture]));
  assert.ok(!isKnown([click, redo], [picture]));
  assert.ok(!isKnown([redo, 'type "a"'], [picture]));
  assert.ok(!isKnown([redo], [picture.replace('9', '900')]));
  assert.ok(!isKnown([redo], [picture, '    + p "a"'], ['picture', 'page']));

  const up = 'press ArrowUp 2 times';
  const scrolled = [
    picture,
    '    - div.scroll-page (scrolled)="0, 12"',
    '    + div.scroll-page (scrolled)="0, 15"',
    '    - caret … 153.23',
    '    + caret … 150.23',
  ];
  const insert = 'the toolbar: "Insert image"';
  assert.ok(isKnown([insert, up], scrolled));
  assert.ok(!isKnown([click, insert, up], scrolled));
  assert.ok(!isKnown([insert, up, 'type "a"'], scrolled));
  assert.ok(!isKnown([insert, up], [...scrolled, '    + p "a"']));
});

test('the wrong letters of a link behind a component are known', () => {
  const blocks = [{ content: [{ type: 'mdx_span' }] }];
  const link = (sign, text) =>
    `    ${sign} a href="https://ada.example" "${text}"`;
  const said = [
    picture,
    link('-', 'y https://ada.examp'),
    link('+', 'https:…'),
  ];
  const typed = ['type "https://ada.example "'];
  assert.ok(isKnownAfter(typed, said, { blocks }));
  assert.ok(!isKnownAfter(typed, said, { blocks: [{ type: 'paragraph' }] }));
  assert.ok(!isKnownAfter(['type "a"'], said, { blocks }));
  assert.ok(!isKnownAfter(typed, [picture, said[2]], { blocks }));
  // A dot between two words makes an address too. A link whose text is in several pieces is only said to a screen reader.
  const words = ['    - link "d more."', '    + link "more.so"'];
  assert.ok(isKnownAfter(['type "so -- well... "'], words, { blocks }));
  assert.ok(!isKnownAfter(['press Delete'], words, { blocks }));
});

test('a comma a pixel farther away from a component is known', () => {
  const blocks = [{ content: [{ type: 'mdx_span' }] }];
  const isKnown = (did, count, scene) => {
    const said = [
      `  picture       ${count} pixels differ, from 309, 136 to 318, 160`,
    ];
    return isKnownAfter(did, said, { parts: ['picture'], blocks, ...scene });
  };
  assert.ok(isKnown([], 78));
  assert.ok(!isKnown([], 7800));
  assert.ok(!isKnown(['type "a"'], 78));
  assert.ok(!isKnown([], 78, { blocks: [{ type: 'paragraph' }] }));
  assert.ok(!isKnown([], 78, { parts: ['picture', 'page'] }));
});

test('a size from before there was less room for the text is known, if nothing else differs', () => {
  const size = (sign, points) => [
    `  ${sign} input … value="${points}"`,
    `  ${sign} combobox "Font size" value="${points}" description="Enter a size from 1 to 400 points."`,
    `  ${sign} StaticText "${points}"`,
  ];
  const isKnown = (...said) =>
    Boolean(known(on('ipad'), [{ said: [picture, ...said] }]));
  assert.ok(isKnown(...size('-', 24), ...size('+', 23)));
  assert.ok(!isKnown(...size('-', 24), ...size('+', '')));
  assert.ok(!isKnown('  - input … value="24"', '  + input … value="23"'));
  assert.ok(!isKnown(...size('-', 24), ...size('+', 23), '  - p "Text"'));
});

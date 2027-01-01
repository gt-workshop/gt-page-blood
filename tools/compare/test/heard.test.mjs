// What a screen reader hears of a made-up page in Chrome, beside what it hears of a made-up window.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareHeard, inWords, pair, read } from '../native/heard.mjs';

/** Nodes as Chrome's protocol gives them. Each is `[role, name, what is in it, its properties]`. */
function protocol(page) {
  const nodes = [];
  function add([role, name = '', inside = [], properties = {}], parentId) {
    const [value, number] = role.split(' ');
    const node = {
      ...{ nodeId: nodes.length + 1, parentId, backendDOMNodeId: 0 },
      ...{ role: { value }, chromeRole: { value: Number(number) } },
      name: {
        value: name,
        sources: [{ type: 'contents', value: { value: name } }],
      },
      properties: Object.entries(properties).map(([one, is]) => ({
        ...{ name: one, value: { value: is } },
      })),
    };
    // A line of a text is no node of the page.
    if (value !== 'InlineTextBox') node.backendDOMNodeId = 100 + node.nodeId;
    nodes.push(node);
    node.childIds = inside.map((one) => add(one, node.nodeId));
    return node.nodeId;
  }
  add(['RootWebArea 0', 'Page', page]);
  return read(nodes);
}
/** What a window says it has told. Each thing is `[number, the one around it, role, name, states]`. */
const told = (things) =>
  things.map(([number, around, role, name, states = '']) => [
    ...[number, around],
    `${role}\t${name ? 'Contents' : 'Nothing'}\t${name}\t\t\t\t\t\t0\t${states}`,
    ...[[0, 0, 10, 10], []],
  ]);
const press = { focusable: true };
const PAGE = [
  [
    'main 118',
    '',
    [
      ['button 9', 'Save', [['StaticText 158', 'Save']], press],
      ['button 9', 'Close', [['StaticText 158', 'Close']], press],
    ],
  ],
];
const WINDOW = [
  [4, -1, 'Main', ''],
  [8, 4, 'Button', 'Save', 'focusable'],
  [12, 8, 'Text', 'Save'],
  [16, 4, 'Button', 'Close', 'focusable'],
  [20, 16, 'Text', 'Close'],
];

test('the same page and window', () => {
  const page = protocol(PAGE);
  const { said, count, moved } = compareHeard(page, told(WINDOW));
  assert.deepEqual({ said, count, moved }, { said: [], count: 5, moved: 0 });
  const [original, native] = inWords(page, told(WINDOW));
  assert.equal(original, native);
  assert.equal(
    original.split('\n')[2],
    '    StaticText 158 "Save" from=Contents'
  );
});

test('a button that is missing, and one that is called something else', () => {
  const one = compareHeard(
    protocol(PAGE),
    told([WINDOW[0], ...WINDOW.slice(3)])
  );
  assert.deepEqual(one.said, [
    'missing: button 9 “Save”',
    'missing: StaticText 158 “Save”',
  ]);
  const other = WINDOW.with(1, [8, 4, 'Button', 'Keep', 'focusable disabled']);
  const { said, moved } = compareHeard(protocol(PAGE), told(other));
  assert.equal(moved, 1);
  assert.deepEqual(said, [
    'name of Button: “Keep” and should be “Save”, in “Save”',
    'disabled of Button: true and should be false, in “Save”',
  ]);
});

test('what belongs to the browser isn’t heard', () => {
  const { ids, things } = protocol([
    [
      'combobox 209',
      'Size',
      [
        [
          'MenuListPopup 128',
          '',
          [['generic 88', '', [['option 127', 'Small']]]],
        ],
      ],
    ],
    [
      'textbox 170',
      'Search',
      [['generic 88', '', [['StaticText 158', 'boats']]]],
      { editable: 'plaintext' },
    ],
    ['StaticText 158', 'River', [['InlineTextBox 101', 'River']]],
  ]);
  const heard = ids.map((id) => things.get(id));
  assert.deepEqual(
    heard.map(({ name }) => name),
    ['Size', 'Small', 'Search', 'River']
  );
  assert.equal(heard[1].parent, ids[0]);
});

test('the same names find each other', () => {
  const all = (names) => names.split(' ').map((name) => ({ role: 'b', name }));
  assert.deepEqual(pair(all('a b c d'), all('b x d')), [1, 2, 3]);
  assert.deepEqual(pair(all('a b'), [{ role: 'c', name: 'a' }]), []);
  assert.deepEqual(pair(all('a b c'), all('a z b c')), [0, , 1, 2]);
});

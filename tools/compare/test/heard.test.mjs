// What a screen reader hears of a made-up page in Chrome, beside what it hears of a made-up window.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareHeard, inWords, pair, read } from '../native/heard.mjs';

/**
 * Nodes as Chrome's protocol gives them. Each is `[role, name, what is in it, its properties, its value]`, and the first
 * one on the page has the number 102.
 */
function protocol(page, special) {
  const nodes = [];
  function add(
    [role, name = '', inside = [], properties = {}, text],
    parentId
  ) {
    const [value, number] = role.split(' ');
    const node = {
      ...{ nodeId: nodes.length + 1, parentId, backendDOMNodeId: 0 },
      ...{ role: { value }, chromeRole: { value: Number(number) } },
      name: {
        value: name,
        sources: [{ type: 'contents', value: { value: name } }],
      },
      value: { value: text },
      properties: Object.entries(properties).map(([one, is]) => ({
        ...{ name: one, value: { value: is } },
      })),
    };
    // A line of a text is no node of the page, and neither is what a stylesheet says.
    if (value !== 'InlineTextBox' && name !== HINT)
      node.backendDOMNodeId = 100 + node.nodeId;
    nodes.push(node);
    node.childIds = inside.map((one) => add(one, node.nodeId));
    return node.nodeId;
  }
  add(['RootWebArea 0', 'Page', page]);
  return read(nodes, special);
}
/** What a window says it has told. Each thing is `[number, the one around it, role, name, states]`. */
const told = (things) =>
  things.map(([number, around, role, name, states = '']) => [
    ...[number, around],
    `${role}\t${name ? 'Contents' : 'Nothing'}\t${name}\t\t\t\t\t\t0\t${states}`,
    ...[[0, 0, 10, 10], []],
  ]);
const press = { focusable: true };
const HINT = 'Start writing…';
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

test('the boxes around the controls of a video are the browser’s', () => {
  const play = ['button 9', 'play', [], press];
  const page = ['generic 88', '', [['generic 88', '', [play]]]];
  const ours = told([
    [1, -1, 'Video', 'A river'],
    [2, 1, 'Generic', ''],
    [3, 2, 'Button', 'play', 'focusable'],
  ]);
  const film = ['Video 182', 'A river', [page]];
  assert.deepEqual(compareHeard(protocol([film]), ours).said, []);
  // Everywhere else a box without a name is one that somebody has put there.
  const { said } = compareHeard(protocol([page]), ours.slice(1));
  assert.ok(said.includes('missing: generic 88 “”'));
});

test('an element where React listens is heard only if the window has it, too', () => {
  const page = protocol([['generic 88', '', PAGE]], { rooms: [102] });
  assert.deepEqual(compareHeard(page, told(WINDOW)).said, []);
  const [main, ...rest] = WINDOW;
  const inGroup = [[2, -1, 'Generic', ''], main.with(1, 2), ...rest];
  assert.deepEqual(compareHeard(page, told(inGroup)).said, []);
  const another = protocol([['generic 88', '', PAGE]]);
  assert.deepEqual(compareHeard(another, told(WINDOW)).said, [
    'parent of Main: nothing and should be 102, in “”',
    'missing: generic 88 “”',
  ]);
  // One of two groups around each other is such an element, and nothing but its number says which.
  for (const room of [102, 103]) {
    const both = [['generic 88', '', [['generic 88', '', PAGE]]]];
    const groups = protocol(both, { rooms: [room] });
    assert.deepEqual(compareHeard(groups, told(inGroup)).said, []);
  }
});

test('the message beside a field is heard before everything else', () => {
  const page = protocol(PAGE, { message: 'Please fill in this field.' });
  const alert = (words) => {
    const [[number, around, line, ...rest]] = told([
      [2, -1, 'Alert', words, 'live=Assertive'],
    ]);
    return [number, around, line.replace('Contents', 'Given'), ...rest];
  };
  const window = told(WINDOW);
  const same = [alert('Please fill in this field.'), ...window];
  assert.deepEqual(compareHeard(page, same).said, []);
  assert.deepEqual(compareHeard(page, window).said, [
    'missing: alert 2 “Please fill in this field.”',
  ]);
});

test('a hint from a stylesheet is heard, and the text of a document only when somebody asks', () => {
  const states = { ...press, required: false };
  const body = [
    'textbox 170',
    'Body',
    [['StaticText 158', HINT]],
    states,
    HINT,
  ];
  const page = protocol([body], { documents: [102] });
  const window = [
    [4, -1, 'TextField', 'Body', 'focusable'],
    [8, 4, 'Text', HINT],
  ];
  assert.deepEqual(compareHeard(page, told(window)).said, []);
  assert.deepEqual(compareHeard(page, told(window.slice(0, 1))).said, [
    `missing: StaticText 158 “${HINT}”`,
  ]);
});

test('the same names find each other', () => {
  const all = (names) => names.split(' ').map((name) => ({ role: 'b', name }));
  assert.deepEqual(pair(all('a b c d'), all('b x d')), [1, 2, 3]);
  assert.deepEqual(pair(all('a b'), [{ role: 'c', name: 'a' }]), []);
  assert.deepEqual(pair(all('a b c'), all('a z b c')), [0, , 1, 2]);
});

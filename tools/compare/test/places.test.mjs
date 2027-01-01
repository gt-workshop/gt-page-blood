// What counts when the places of everything in Chrome and in a native window are compared.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { comparePlaces } from '../native/places.mjs';

/** The lines of a tree: an element is [tag, class, rect, children, isDrawn], and a text is [text, rect]. */
function lines(nodes, depth = 0) {
  return nodes.flatMap(([tag, text, rect, children, isDrawn]) =>
    children
      ? [
          [depth, tag, text, rect, Boolean(isDrawn)],
          ...lines(children, depth + 1),
        ]
      : [[depth, '', tag, text]]
  );
}
/** What is said about a window that shows `native` where the original shows `original`. */
function compare(original, native, without) {
  const { said, count, moved } = comparePlaces(
    lines(original),
    lines(native),
    without
  );
  return { said, count, moved };
}
const box = (at, ...children) => ['div', 'box', at, children];
const card = (at, ...children) => ['div', 'card', at, children, true];
const hill = (y) => ['Hill', [0, y, 30, 20]];
const lake = (y) => ['Lake', [0, y, 30, 20]];

test('an element that nobody can see may have another size', () => {
  assert.deepEqual(
    compare(
      [box([0, 0, 100, 60], hill(10), ['b', '', [0, 30, 30, 20], [lake(30)]])],
      [box([0, 10, 100, 40], hill(10), ['b', '', [0, 30, 30, 20], [lake(30)]])]
    ),
    { said: [], count: 2, moved: 0 }
  );
});

test('one that takes what is in it along is named once', () => {
  assert.deepEqual(
    compare(
      [
        box(
          [0, 0, 100, 60],
          card([0, 0, 100, 20], hill(0)),
          card([0, 30, 100, 20], lake(30))
        ),
      ],
      [
        box(
          [0, 3, 100, 60],
          card([2, 3, 100, 20], ['Hill', [2, 3, 30, 20]]),
          card([2, 33, 100, 20], ['Lake', [2, 33, 30, 20]])
        ),
      ]
    ),
    {
      said: [
        'All that is in div.box “HillLake” is 3 lower and 2 further right than it should be',
      ],
      count: 4,
      moved: 4,
    }
  );
});

test('a thing that somebody can see is named with its place', () => {
  const { said, moved } = compare(
    [box([0, 0, 100, 60], card([0, 0, 100, 20], hill(0)), lake(30))],
    [box([0, 0, 100, 60], card([0, 0, 100, 24], hill(2)), lake(30.003))]
  );
  assert.deepEqual(said, [
    '“Hill” is at 0 2 30 20 and should be at 0 0 30 20',
    'div.card “Hill” is at 0 0 100 24 and should be at 0 0 100 20',
  ]);
  assert.equal(moved, 2);
});

test('what only one of them shows', () => {
  assert.deepEqual(
    compare(
      [
        box([0, 0, 9, 9], hill(0)),
        ['svg', 'pen', [9, 0, 9, 9], []],
        box([0, 0, 9, 9]),
      ],
      [box(undefined, ['Hill', undefined]), card([0, 0, 9, 9], lake(0))]
    ).said,
    [
      'div.box “Hill” can only be seen in the original',
      'svg.pen is only in the original, at 9 0 9 9',
      'div.card “Lake” is only in the native window, at 0 0 9 9',
    ]
  );
});

test('what is only drawn, of which a window says no more than where it is', () => {
  const needle = (at, isDrawn) => ['div', 'needle', at, [], isDrawn];
  const gauge = (...given) => [box([0, 0, 99, 9], needle(...given))];
  const at = [0, 0, 9, 9];
  assert.deepEqual(compare(gauge(at, true), gauge(at)), {
    said: [],
    count: 1,
    moved: 0,
  });
  assert.deepEqual(compare(gauge(at, true), gauge(undefined)).said, [
    'div.needle can only be seen in the original',
  ]);
});

test('the parts of a large library are no elements of their own', () => {
  const row = ['button', 'row', [0, 0, 99, 20], [hill(0)]];
  const list = (name, ...children) => ['div', name, [0, 0, 99, 99], children];
  for (const name of ['document-list', 'long-list'])
    assert.deepEqual(
      compare(
        [list('document-list', row, row)],
        [list(name, ['div', 'rows calm', [0, 0, 99, 40], [row, row]])]
      ),
      { said: [], count: 4, moved: 0 }
    );
});

test('what counts as the last thing around it, wherever that has it', () => {
  const update = ['button', 'desktop-update', [0, 0, 30, 20], [hill(0)]];
  const stats = ['div', 'doc-stats', [40, 0, 30, 20], [lake(0)]];
  const top = (...children) => [
    ['div', 'stats-slot', [0, 0, 99, 20], children],
  ];
  assert.deepEqual(compare(top(update, stats), top(stats, update)), {
    said: [],
    count: 3,
    moved: 0,
  });
});

test('the controls of components, which a window has behind its document', () => {
  const page = (...children) => [
    'div',
    'scroll-page',
    [0, 0, 99, 99],
    children,
  ];
  const surface = (...children) => [
    'div',
    'writing-surface',
    [0, 0, 99, 300],
    children,
  ];
  const bar = (tag, name, y) => [
    tag,
    name,
    [0, y, 99, 20],
    [['button', 'grip', [0, y, 9, 20], []]],
  ];
  const shown = [
    surface(...[40, 200].map((y) => bar('div', 'jsx-controls', y))),
  ];
  const at = (y) => [
    surface(),
    ['inside', '', undefined, [200, y].map((one) => bar('inside', '', one))],
  ];
  assert.deepEqual(compare([page(...shown)], [page(...at(40))]), {
    said: [],
    count: 1,
    moved: 0,
  });
  assert.deepEqual(compare([page(...shown)], [page(...at(43))]).said, [
    'button.grip is at 0 43 9 20 and should be at 0 40 9 20',
  ]);
});

test('while a film fills the window, only the pictures count', () => {
  const page = (film, text) => [
    box([0, 0, 100, 60], ['video', '', film, []], hill(text)),
  ];
  assert.deepEqual(compare(page([0, 0, 100, 60], 10), page(undefined, 30)), {
    said: [],
    count: 0,
    moved: 0,
  });
  const small = [0, 0, 50, 30];
  assert.equal(compare(page(small, 10), page(small, 30)).moved, 1);
});

test('what a run leaves out', () => {
  assert.deepEqual(
    compare([card([0, 0, 9, 9], hill(0)), lake(0)], [lake(0)], ['card']),
    { said: [], count: 1, moved: 0 }
  );
});

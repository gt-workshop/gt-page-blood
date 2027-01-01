// Presses buttons and keys of both toolbars for the same random documents. After every step both have the same text, the
// same selection and the same toolbar.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  Chance,
  randomDocument,
  randomText,
  seed,
} from '../../../doc/test/random.mjs';
import { Both, PLATFORMS, usual } from './both.mjs';
import { ours } from './ours.mjs';
import { randomSelection } from './selections.mjs';

/** The keys of a keyboard with what they type on a Mac when Option is held. */
const KEYS = [
  ...[
    ['z', 90],
    ['y', 89],
    ['b', 66],
    ['i', 73],
    ['u', 85],
  ].flatMap(([key, code]) => [
    { key, code, mod: true },
    { key: key.toUpperCase(), code, mod: true, shift: true },
    { key, code },
  ]),
  ...[
    ['<', 188],
    ['>', 190],
  ].map(([key, code]) => ({ key, code, mod: true, shift: true })),
  ...[
    ['¡', 49],
    ['™', 50],
    ['º', 48],
  ].map(([key, code]) => ({ key, code, mod: true, alt: true })),
  ...[
    ['Enter', 13],
    ['Tab', 9],
    ['Backspace', 8],
    ['Delete', 46],
  ].flatMap(([key, code]) => [
    { key, code },
    { key, code, shift: true },
    { key, code, mod: true },
  ]),
  { key: 'a', code: 65, mod: true },
];

/** What someone can do, in both editors. Each gives what a failure calls it. */
const ACTIONS = {
  select: (c, both) => both.select(randomSelection(c, both.state.doc)),
  type(c, both) {
    const text = randomText(c);
    both.view.dispatch(both.state.tr.insertText(text));
    ours.typeText(both.ours, text, usual);
  },
  press(c, both) {
    const controls = [...both.controls()].filter(
      ([label, { onClick, disabled }]) =>
        onClick && !disabled && !/link|image|MDX/i.test(label)
    );
    const [label, { onClick }] = c.pick(controls);
    both.focused = false;
    onClick();
    assert.equal(ours.press(both.ours, label, usual), both.focused, label);
    return label;
  },
  choose(c, both) {
    const { options, onChange } = both.controls().get('Text style');
    const style = String(c.pick(options).value);
    both.focused = false;
    onChange({ currentTarget: { value: style, querySelector: () => null } });
    assert.equal(ours.choose(both.ours, style, usual), both.focused, style);
    return style;
  },
  resize(c, both) {
    const { onChange, onDismiss, disabled } = both.controls().get('Font size');
    if (disabled) return 'nothing';
    const points = c.pick([8, 10.5, 12, 96, 400]);
    both.focused = false;
    onChange(points);
    onDismiss();
    assert.equal(ours.resize(both.ours, points, usual), both.focused, 'size');
    return points;
  },
  key(c, both) {
    const { mod, ...given } = c.pick(KEYS);
    const held = {
      shift: false,
      alt: false,
      ...given,
      ctrl: !!mod && both.platform !== 'Mac',
      meta: !!mod && both.platform === 'Mac',
    };
    const event = {
      key: held.key,
      keyCode: held.code,
      shiftKey: held.shift,
      altKey: held.alt,
      ctrlKey: held.ctrl,
      metaKey: held.meta,
    };
    // The original comes last, because it is asked where the cursor is.
    const own = ours.key(both.ours, held, (side) => both.isAtEdge(side), usual);
    const handled = both.original.plugins.some((plugin) =>
      plugin.props.handleKeyDown(both.view, event)
    );
    assert.equal(own, handled, JSON.stringify(held));
    return JSON.stringify(held);
  },
};

test('toolbars and keys do the same', () => {
  const count = 400 * Number(process.env.TIMES ?? 1);
  let steps = 0;
  for (let i = 0; i < count; i++) {
    const own = (seed + i * 7919) >>> 0;
    const c = new Chance(own);
    const document = randomDocument(c);
    const both = new Both(document, c.pick(Object.keys(PLATFORMS)));
    const said = [];
    let before = both.state;
    try {
      both.compare('at first');
      for (let n = 0; n < 15; n++) {
        both.wait(c.pick([50, 200, 1000]));
        const name = c.pick([
          'select',
          'select',
          'type',
          'press',
          'press',
          'choose',
          'resize',
          'key',
          'key',
        ]);
        said.push(name);
        before = both.state;
        said.push(ACTIONS[name](c, both) ?? '');
        both.compare(said.join(' '));
        steps++;
      }
    } catch (error) {
      const { selection, doc } = before;
      const shown = [
        said.join(' '),
        JSON.stringify(selection),
        JSON.stringify(doc),
        error.message,
      ];
      throw new Error(`Run it again with SEED=${own}\n${shown.join('\n')}`, {
        cause: error,
      });
    }
  }
  console.log(`${steps} steps`);
});

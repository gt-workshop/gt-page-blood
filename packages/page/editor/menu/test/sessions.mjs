// What someone does with the context menu of the original, step by step.
import { state } from '../../../../doc/test/original.mjs';
import { randomPosition } from '../../../../doc/test/random.mjs';
import {
  document,
  hasComponent,
  selection,
  typed,
} from '../../links/test/sessions.mjs';
import { redo, undo } from '../../links/test/theirs.mjs';
import { Pointed } from './theirs.mjs';

const { AllSelection, NodeSelection, Selection } = state;

/** What `posAtCoords` can say about a place, often one that is selected. */
function randomHit(c, { doc, selection: now }) {
  const at = c.is(0.3)
    ? randomPosition(c, doc, now.from, now.to)
    : randomPosition(c, doc);
  const place = doc.resolve(at);
  const { depth, nodeAfter, nodeBefore } = place;
  const around = Array.from({ length: depth }, (_, i) => place.before(i + 1));
  const inside = c.pick([
    ...[around.at(-1) ?? -1, around.at(-1) ?? -1, -1, ...around],
    ...(nodeAfter ? [at, at] : []),
    ...(nodeBefore ? [at - nodeBefore.nodeSize] : []),
  ]);
  // Nothing comes before the document.
  const side = c.pick(at ? [-1, 1, 1, 0] : [1, 0]);
  // The original takes the wrong word in a line with a component, whose ends it doesn't count.
  return hasComponent(place.parent) ? undefined : { at, inside, side };
}

const KEYS = [
  ...[['ContextMenu'], ['F10', '', 'shift'], ['F10'], ['x', 'KeyX']],
  ...[
    ['|', 'Backslash', 'shift', 'meta'],
    ['X', 'KeyX', 'shift', 'ctrl'],
  ],
  ...[
    ['\\', 'Backslash', 'meta'],
    ['x', 'KeyX', 'ctrl'],
  ],
  ...[
    ['|', 'Backslash', 'shift', 'ctrl'],
    ['X', 'KeyX', 'shift', 'meta'],
  ],
];
const note = (c) => (c.is(0.2) ? c.below(4) : -1);

/** What someone does in the document. */
const IN_DOCUMENT = {
  point(c, { view }) {
    const hit = randomHit(c, view.state);
    const press = c.is(0.8)
      ? { button: 2, held: c.is(0.1) ? ['shift'] : [] }
      : { button: 0, held: c.pick([['ctrl'], ['ctrl'], ['ctrl', 'shift']]) };
    const x = c.pick([100, 104, 120, 121, 79, 300]);
    return hit && { ...hit, ...press, x, note: note(c) };
  },
  key(c) {
    const [text, code = '', ...held] = c.pick(KEYS);
    return { text, code, held, note: note(c) };
  },
  select: (c, { view }) => ({ selection: selection(c, view.state.doc) }),
  // Ours puts the link of an address that someone types there in another place, see `hasComponent`.
  type: (c, { view }) =>
    hasComponent(view.state.selection.$from.parent)
      ? undefined
      : { text: typed(c) },
  undo: () => ({}),
  redo: () => ({}),
  wait: (c) => ({ at: c.pick([100, 499, 501]) }),
};
const ASKING = ['point', 'point', 'point', 'key', 'key'];
const OTHER = ['select', 'select', 'type', 'type', 'undo', 'redo', 'wait'];

/** What they do while the menu is open. */
const IN_MENU = {
  press: (c, { menu }) => ({ text: c.pick(menu.controls()), isOn: c.is(0.8) }),
  close: (c) => ({ isOn: c.is(0.5) }),
  'key in menu': (c) => ({ text: c.pick(['Escape', 'Tab', 'a']) }),
};
const CHOOSING = ['press', 'press', 'press', 'press', 'close', 'key in menu'];

/** What the browser answers, while the document may have lost the focus. */
const answer = (c) => ({
  act: 'answer',
  isOn: c.is(0.7),
  text: c.is(0.8) ? 'Snow' : '',
  held: c.is(0.15) ? ['elsewhere'] : [],
});

function next(c, page) {
  const isWaiting = page.copies.length > 0;
  if (isWaiting && c.is(0.6)) return answer(c);
  const isOpen = page.menu.controls().length > 0;
  if (isOpen && !isWaiting && c.is(0.8)) {
    const act = c.pick(CHOOSING);
    return { act, ...IN_MENU[act](c, page) };
  }
  const act = c.pick(c.is(isOpen ? 0.3 : 0.7) ? ASKING : OTHER);
  const how = IN_DOCUMENT[act](c, page);
  return how && { act, ...how };
}

const NOTHING = {
  ...{ text: '', code: '', held: [], at: 0, inside: -1, side: 0, x: 0 },
  ...{ button: 0, note: -1, isOn: false, selection: {} },
};

/** A document, what is selected in it, what someone may do, and what they do. */
export async function randomSession(c) {
  const doc = document(c);
  const may = {
    ...{ isMac: c.is(0.7), canCopy: c.is(0.9) },
    ...{ hasFiles: c.is(0.7), isFramed: c.is(0.1) },
  };
  const selected = selection(c, doc);
  const page = new Pointed(doc, selected, may);
  const acts = [];
  const seen = [];
  for (let i = 6 + c.below(20); i > 0; i--) {
    const how = next(c, page);
    if (!how) continue;
    const act = { ...NOTHING, ...how };
    page.asks = [];
    const isDone = await does(page, act);
    page.menu.change();
    acts.push(act);
    seen.push({ is_done: isDone, ...shown(page) });
  }
  return { session: [doc.toJSON(), selected, may, acts], seen };
}

/** Does something, and says whether it was for anything. */
async function does(page, act) {
  const { view, menu } = page;
  const { tr, doc } = view.state;
  const held = {
    shiftKey: act.held.includes('shift'),
    ctrlKey: act.held.includes('ctrl'),
    metaKey: act.held.includes('meta'),
  };
  switch (act.act) {
    case 'select':
      view.dispatch(tr.setSelection(Selection.fromJSON(doc, act.selection)));
      return true;
    case 'type':
      view.dispatch(tr.insertText(act.text));
      return true;
    case 'undo':
    case 'redo':
      return { undo, redo }[act.act](view.state, view.dispatch);
    case 'wait':
      page.now += act.at;
      return true;
    case 'point': {
      const { at: pos, inside, side: affinity, button, x, note } = act;
      Object.assign(page, { hit: { pos, inside, affinity }, note });
      const event = { ...held, button, clientX: x, clientY: 10 };
      const isDone = page.hear('mousedown', event);
      page.hear('contextmenu', event);
      return isDone;
    }
    case 'key':
      page.note = act.note;
      return page.hear('keydown', { ...held, key: act.text, code: act.code });
    case 'press': {
      page.isAllowed = act.isOn;
      const isDone = menu.press(act.text);
      await new Promise(setImmediate);
      return isDone;
    }
    case 'close':
      if (!menu.controls().length) return false;
      page.leave({ type: act.isOn ? 'scroll' : 'pointerdown' });
      return true;
    case 'key in menu': {
      const panel = menu.find(({ props }) => props.role === 'menu');
      if (!panel) return false;
      let isDone = false;
      panel.props.onKeyDown({
        key: act.text,
        nativeEvent: {},
        preventDefault: () => void (isDone = true),
      });
      return isDone;
    }
    case 'answer': {
      page.hasFocus = !act.held.includes('elsewhere');
      const { done, fail } = page.copies.shift();
      if (act.isOn) done(act.text);
      else fail(new Error('refused'));
      await new Promise(setImmediate);
      page.hasFocus = true;
      return true;
    }
  }
  throw new Error(act.act);
}

function shown({ view, menu, problem, asks, form }) {
  const { doc, selection: now } = view.state;
  const kind =
    now instanceof AllSelection
      ? 'all'
      : now instanceof NodeSelection
        ? 'node'
        : 'text';
  const places = kind === 'all' ? [0, 0] : [now.anchor, now.head];
  return {
    ...{ html: menu.html(), problem, asks, doc: doc.toJSON() },
    ...{ selection: [kind, ...places], form },
  };
}

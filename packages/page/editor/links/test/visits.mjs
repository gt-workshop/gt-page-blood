// What someone does with the window beside a link in the original, step by step.
import { schema, state } from '../../../../doc/test/original.mjs';
import { randomPosition } from '../../../../doc/test/random.mjs';
import { address } from './addresses.mjs';
import { document, hasComponent, selection, typed } from './sessions.mjs';
import { Page, redo, undo } from './theirs.mjs';

const { AllSelection, NodeSelection, Selection } = state;

/** Where a link starts, or another text. */
function place(c, doc) {
  const links = [];
  const others = [1];
  doc.descendants(
    (node, pos) =>
      void (
        node.isText &&
        (schema.marks.link.isInSet(node.marks) ? links : others).push(pos)
      )
  );
  return c.pick(links.length && c.is(0.9) ? links : others);
}
const KEYS = [
  ...[
    ['k', 'meta'],
    ['k', 'meta'],
    ['K', 'ctrl'],
    ['Enter', 'alt'],
    ['Enter', 'alt'],
    ['Escape'],
    ['Escape'],
  ],
  ...[
    ['k'],
    ['k', 'meta', 'ctrl'],
    ['k', 'meta', 'shift'],
    ['k', 'meta', 'alt'],
    ['Enter', 'alt', 'shift'],
    ['Enter', 'alt', 'ctrl'],
    ['x'],
  ],
];
const pressed = (c, keys) => {
  const [text, ...held] = c.pick(keys);
  return {
    text,
    held: [...held, ...['repeat', 'composing'].filter(() => c.is(0.1))],
  };
};

/** What someone does in the document. */
const IN_DOCUMENT = [
  (c, page) => ({
    act: 'select',
    selection: selection(c, page.view.state.doc),
    isOn: c.is(0.3),
  }),
  (c, page) => ({
    act: 'select',
    selection: cursorIn(c, page.view.state.doc),
    isOn: c.is(0.2),
  }),
  (c, page) => ({
    act: 'select',
    selection: cursorIn(c, page.view.state.doc),
    isOn: false,
  }),
  (c, page) => ({
    act: 'click',
    at: place(c, page.view.state.doc),
    isOn: c.is(0.2),
  }),
  (c, page) => ({
    act: 'click',
    at: place(c, page.view.state.doc),
    isOn: false,
  }),
  (c) => ({ act: 'key', ...pressed(c, KEYS) }),
  (c) => ({ act: 'key', ...pressed(c, KEYS) }),
  () => ({ act: 'button' }),
  (c) => ({ act: 'type', text: typed(c) }),
  (c) => ({ act: c.pick(['undo', 'redo']) }),
  (c) => ({ act: 'focus', isOn: c.is(0.7) }),
  (c) => ({ act: 'wait', at: c.pick([100, 499, 501]) }),
  () => ({ act: 'dismiss' }),
];
/** What they do in the window while there is one. */
const IN_WINDOW = [
  (c) => ({ act: 'text', text: c.is(0.3) ? '' : typed(c) + typed(c) }),
  (c) => ({
    act: 'address',
    text: c.is(0.4)
      ? address(c)
      : c.pick(['example.net', ' https://a.b ', 'mailto:x@y.zz', '#a', '']),
  }),
  (c) => ({ act: 'address', text: c.pick(['example.org/b', 'other.md']) }),
  () => ({ act: 'press', text: 'Apply link' }),
  () => ({ act: 'submit' }),
  () => ({ act: 'press', text: 'Edit link' }),
  (c) => ({
    act: 'press',
    text: c.pick([
      'Cancel',
      'Copy link',
      'Copy link',
      'Open link',
      'Remove link',
    ]),
  }),
  (c) => ({
    act: 'form key',
    ...pressed(c, [['Enter'], ['Enter'], ['Escape'], ['a']]),
  }),
];

/** A cursor in a link, or at its start. */
function cursorIn(c, doc) {
  const at = place(c, doc);
  return Selection.near(
    doc.resolve(
      randomPosition(c, doc, at, at + (doc.nodeAt(at)?.nodeSize ?? 1) - 1)
    )
  ).toJSON();
}

/** A document, what someone may do with it, and what they do. */
export async function randomVisit(c) {
  const doc = document(c);
  const may = {
    canEdit: c.is(0.85),
    canCopy: c.is(0.85),
    hasFiles: c.is(0.7),
    isFramed: c.is(0.1),
  };
  const selected = selection(c, doc);
  const page = new Page(doc, selected, may);
  const acts = [];
  const seen = [];
  for (let i = 6 + c.below(16); i > 0; i--) {
    const choices = page.copies.length
      ? [() => ({ act: 'copied', isOn: c.is(0.6) })]
      : page.window && c.is(0.7)
        ? IN_WINDOW
        : IN_DOCUMENT;
    const act = {
      text: '',
      at: 0,
      held: [],
      isOn: false,
      selection: {},
      ...c.pick(choices)(c, page),
    };
    page.asks = [];
    const isDone = await does(page, act);
    if (isDone === undefined) continue;
    page.screen.change();
    acts.push(act);
    seen.push({
      is_done: isDone,
      html: page.screen.html(),
      asks: page.asks,
      ...shown(page.view.state),
    });
  }
  return { visit: [doc.toJSON(), selected, may, acts], seen };
}

/** Does something, and says whether it was for anything, or nothing if nobody can do it now. */
async function does(page, { act, text, at, held, isOn, selection: selected }) {
  const { rules, screen, view } = page;
  const { tr, doc, selection: now } = view.state;
  const event = {
    ...keyEvent(text, held),
    isStopped: false,
    preventDefault: () => void (event.isStopped = true),
  };
  const field = (is) =>
    screen.find(
      ({ tag, props }) => tag === 'input' && !props.readOnly && is(props)
    );
  const write = (input) =>
    input && (input.props.onChange({ target: { value: text } }), true);
  switch (act) {
    case 'select':
      view.dispatch(
        tr
          .setSelection(Selection.fromJSON(doc, selected))
          .setMeta('pointer', isOn)
      );
      return true;
    case 'type':
      // See `hasComponent`.
      if (!view.editable || hasComponent(now.$from.parent)) return undefined;
      view.dispatch(tr.insertText(text));
      return true;
    case 'undo':
    case 'redo':
      return view.editable
        ? { undo, redo }[act](view.state, view.dispatch)
        : undefined;
    case 'wait':
      page.now += at;
      return true;
    case 'focus':
      page.hasFocus = isOn;
      return true;
    case 'click': {
      globalThis.document = { getSelection: () => ({ isCollapsed: true }) };
      rules.click(view, {
        ...event,
        metaKey: isOn,
        target: { closest: () => ({ at }) },
      });
      return true;
    }
    case 'key':
      return rules.key(view, event);
    case 'button':
      if (!view.editable) return undefined;
      // The toolbar gives the focus to the document first, and only a form that is there already doesn't take it again.
      if (rules.window()?.props.panel.editing) view.focus();
      rules.button();
      return true;
    case 'dismiss':
      if (!page.window) return undefined;
      page.window.props.onToggle({ newState: 'closed' });
      return true;
    case 'text':
      return write(field((props) => !props['aria-label']));
    case 'address':
      return write(field((props) => props['aria-label']));
    case 'form key':
    case 'submit': {
      const form = screen.find(({ tag }) => tag === 'form');
      if (!form) return undefined;
      if (act === 'submit') form.props.onSubmit(event);
      else form.props.onKeyDownCapture({ ...event, nativeEvent: event });
      return event.isStopped;
    }
    case 'press': {
      const button = screen.find(
        ({ tag, props }) =>
          tag === 'button' && (props['aria-label'] ?? props.children) === text
      );
      if (!button || button.props.disabled) return undefined;
      const { key } = rules.window();
      // The button is gone once the window is, or once it shows the form.
      const isThere = () =>
        rules.window()?.key === key && !rules.window().props.panel.editing;
      button.props.onClick({ ...event, currentTarget: { closest: isThere } });
      return true;
    }
    case 'copied': {
      const copy = page.copies.shift();
      if (isOn) copy.done();
      else copy.fail(new Error('refused'));
      await new Promise(setImmediate);
      return true;
    }
  }
  throw new Error(act);
}
const keyEvent = (key, held) => ({
  key,
  metaKey: held.includes('meta'),
  ctrlKey: held.includes('ctrl'),
  altKey: held.includes('alt'),
  shiftKey: held.includes('shift'),
  repeat: held.includes('repeat'),
  isComposing: held.includes('composing'),
});

function shown({ doc, selection: now }) {
  const kind =
    now instanceof AllSelection
      ? 'all'
      : now instanceof NodeSelection
        ? 'node'
        : 'text';
  return {
    doc: doc.toJSON(),
    selection: kind === 'all' ? [kind, 0, 0] : [kind, now.anchor, now.head],
  };
}

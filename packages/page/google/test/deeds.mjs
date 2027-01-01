// What a person can do with Google Docs in the whole window. Whatever they press or write in the original, they press and
// write in ours too. For the rest, a deed says what ours does with `ours`.
import { DEEDS as USUAL } from '../../../google/test/deeds.mjs';
import { document, Event } from '../../../google/test/browser.mjs';
import { originals } from '../../../google/test/theirs.mjs';
import { randomEdits, TYPING } from '../../../google/test/edits.mjs';
import { schema as edited } from '../../../doc/test/original.mjs';
import { randomRange } from '../../../doc/test/random.mjs';

const { linked, schema, state } = originals;
/** The edit that makes `next` of a document, in one piece. */
function change(now, next) {
  const from = now.doc.content.findDiffStart(next.content);
  if (from === null) return undefined;
  const { a, b } = now.doc.content.findDiffEnd(next.content);
  const overlap = Math.max(0, from - Math.min(a, b));
  return now.tr.replace(from, a + overlap, next.slice(from, b + overlap));
}
const google = (what) => ({ $: 'Google', _0: { $: 'Docs', _0: what } });
const comments = (what) => google({ $: 'Comments', _0: what });

/** What happens between the document and Google Docs, or in the window, with how often. */
const OWN = {
  type: [
    30,
    (c, desk) => {
      const { page, editable, busy } = desk.google;
      if (desk.front || !page || !editable || busy) return undefined;
      // The edits are made with a schema of their own, whose marks are others for this editor.
      const shown = edited.nodeFromJSON(desk.view.state.doc.toJSON());
      const next = randomEdits(c, shown, {
        count: 1 + c.below(2),
        kinds: c.is(0.9) ? TYPING : undefined,
        odd: 0.01,
      });
      const tr = change(desk.view.state, schema.nodeFromJSON(next.toJSON()));
      if (!tr) return undefined;
      const steps = tr.steps.map((step) => step.toJSON());
      return {
        act: () => desk.view.dispatch(tr),
        ours: (our) => our.edit(steps),
      };
    },
  ],
  select: [
    10,
    (c, desk) => {
      if (!desk.google.page || desk.front) return undefined;
      const { doc, tr } = desk.view.state;
      const all = c.is(0.8) ? randomRange(c, doc) : [1, 1];
      const [anchor, head] = all.map((at) => doc.resolve(at));
      const selection = state.TextSelection.between(anchor, head);
      if (!(selection instanceof state.TextSelection)) return undefined;
      const quote = linked.commentSelection({ doc, selection })?.quote ?? '';
      if (!quote.isWellFormed()) return undefined;
      return {
        name: JSON.stringify(quote),
        act: () => desk.view.dispatch(tr.setSelection(selection)),
        ours: (our) => our.select(selection.anchor, selection.head),
      };
    },
  ],
  mark: [
    3,
    (c, desk) => {
      const quote = c.pick(desk.google.quotes ?? []);
      if (!quote || desk.front) return undefined;
      return {
        name: quote.id,
        act: () => desk.google.toggleComments(true, quote.id),
        ours: (our) => our.tell(comments({ $: 'Show', _0: quote.id })),
      };
    },
  ],
  shortcut: [
    3,
    (_c, desk) =>
      desk.google.canComment && !desk.front
        ? {
            act: () => desk.google.addComment(),
            ours: (our) => our.tell(comments('Add')),
          }
        : undefined,
  ],
  /** People open a menu before they choose something in it, or close it again. */
  menu: [
    20,
    (c, desk) => {
      const { menu } = desk;
      if (!menu || desk.front) return undefined;
      const isOpen = menu.getAttribute('aria-expanded') === 'true';
      if (isOpen && c.is(0.8)) return USUAL.menu[1](c, desk);
      return {
        name: isOpen ? 'closes' : 'opens',
        act() {
          desk.opened = menu;
          menu.click();
        },
      };
    },
  ],
  /** In the field of a comment. */
  key: [
    6,
    (c, desk) => {
      const field = desk
        .controls('comments')
        .find((node) => node.localName === 'textarea');
      if (!field) return undefined;
      const [key, isHeld] = c.pick([
        ['Escape', false],
        ['Enter', true],
        ['Enter', false],
      ]);
      const at = desk.places.indexOf(field);
      const event = new Event('keydown', {
        bubbles: true,
        cancelable: true,
        key,
        metaKey: isHeld,
        ctrlKey: false,
        isComposing: false,
      });
      return {
        name: key,
        act: () => field.dispatchEvent(event),
        ours: (our) => our.keyAt(at, key, isHeld),
      };
    },
  ],
  /** Presses Escape in a dialog, or the page beside it. */
  dismiss: [
    4,
    (_c, { front }) =>
      front && front.id !== 'other'
        ? {
            act: () =>
              front.dispatchEvent(new Event('cancel', { cancelable: true })),
            ours: (our) => our.dismiss(),
          }
        : undefined,
  ],
  /** Goes to a document of this computer. */
  leave: [
    2,
    (c, desk) => {
      if (desk.front || (!desk.google.file && c.is(0.9))) return undefined;
      const id = c.pick(['a', 'b']);
      return {
        name: id,
        act: () => desk.leaveFor(id),
        ours: (our) => our.tell({ $: 'Files', _0: { $: 'Open', _0: id } }),
      };
    },
  ],
  /** The renaming of a document on this computer stands for everything else that can be in front. */
  cover: [
    12,
    (c, desk) => {
      const deed = USUAL.cover[1](c, desk);
      if (!deed) return undefined;
      const what =
        deed.name === 'on'
          ? { $: 'Rename', _0: 'a' }
          : { $: 'Dialog', _0: 'Close' };
      return {
        ...deed,
        ours: (our) => our.tell({ $: 'Files', _0: what }),
      };
    },
  ],
};
/** Those that are the same as in the tests of `google`, told to the page. */
const told = (name, tell) => {
  const [often, make] = USUAL[name];
  return [
    often,
    (c, desk) => {
      const deed = make(c, desk);
      return deed && { ...deed, ours: (our) => tell(our, deed) };
    },
  ];
};
const toGoogle = (our, { tell }) => our.tell(google(tell));

export const DEEDS = {
  ...USUAL,
  ...OWN,
  hide: told('hide', toGoogle),
  online: told('online', toGoogle),
  paste: told('paste', (our, { paste }) => our.paste(paste)),
  save: told('save', (our) => our.save()),
  // The buttons for these are in the line below the page, which the bench of the original doesn't have.
  link: told('link', (our, { tellLinks }) =>
    our.tell({ $: 'Link', _0: tellLinks })
  ),
};

/** Lets ours do what somebody has done with the original. */
export function follow(deed, our, desk) {
  const { places } = desk;
  const before = places.map(({ value }) => value);
  let touched;
  const hear = ({ type, target }) => {
    touched ??= { type, target };
    // Nobody writes in a field without the focus.
    if (type === 'input') target.focus();
  };
  const kinds = ['click', 'input'];
  for (const kind of kinds) document.addEventListener(kind, hear, true);
  deed.act();
  for (const kind of kinds) document.removeEventListener(kind, hear, true);
  if (!touched) return deed.ours(our);
  const at = places.indexOf(touched.target);
  if (touched.target !== desk.opened) our.leaveMenu();
  const { type, target } = touched;
  if (type !== 'input') our.pressAt(at);
  // React doesn't tell the original of a text that was in the field already.
  else if (target.value !== before[at]) our.writeAt(at, target.value);
}

// What someone does with links in an editor of the original, step by step.
import { autoLink } from '../../../../../apps/page/src/editor/autolink.ts';
import {
  applyLink,
  linkSelection,
  linkTarget,
  linkText,
  removeLink,
} from '../../../../../apps/page/src/editor/links.ts';
import {
  commands,
  fontSize,
  history,
  lists,
  model,
  schema,
  state,
} from '../../../../doc/test/original.mjs';
import {
  randomDocument,
  randomMarks,
  randomPosition,
  randomRange,
  randomText,
} from '../../../../doc/test/random.mjs';

const { AllSelection, EditorState, NodeSelection, Selection, TextSelection } =
  state;

/** Words that someone types, many of them addresses or the start of one. */
const WORDS = [
  ...[
    'example.org',
    'gt.page',
    'https://a.b/c_(d)',
    'me@example.org',
    'README.md',
    'www.a.bc/x?y=z',
    'https://x.yz/é🌊',
    'e.g.',
  ],
  ...[
    'example',
    '.org',
    'https://',
    'a',
    '(',
    '"',
    '“',
    '.',
    ')',
    ').',
    ',',
    '…',
    '’',
    '!',
  ],
];
const SPACES = [' ', ' ', ' ', '\u00a0', '\u3000', '\n', '  ', ' x', '\t'];
export const typed = (c) =>
  c.pick([
    () => c.pick(WORDS),
    () => c.pick(WORDS),
    () => c.pick(SPACES),
    () => c.pick(SPACES),
    () => randomText(c),
  ])();
const HREFS = [
  'https://a.b',
  'https://example.org/guide',
  'mailto:a@b.cd',
  '#c',
  '../guide.md',
];

/** A document in which many words are links. Some lead to its headings. */
export function document(c) {
  let { tr } = EditorState.create({ doc: randomDocument(c) });
  const hrefs = [...HREFS];
  tr.doc.descendants((node) => {
    if (node.type !== schema.nodes.heading && node.type !== schema.nodes.title)
      return;
    const id = `#${node.textContent.trim().toLowerCase().replaceAll(' ', '-')}`;
    hrefs.push(id, id, id);
  });
  const link = () =>
    schema.mark('link', {
      href: c.pick(hrefs),
      title: c.pick([null, null, 'A']),
    });
  for (let i = c.below(4); i > 0; i--)
    tr = tr.addMark(...randomRange(c, tr.doc), link());
  return tr.doc;
}
export function selection(c, doc) {
  if (c.is(0.07)) return { type: 'all' };
  const near = (pos) => Selection.near(doc.resolve(pos), c.pick([-1, 1]));
  if (c.is(0.05)) return near(randomPosition(c, doc)).toJSON();
  if (c.is(0.5))
    return TextSelection.between(
      doc.resolve(randomPosition(c, doc)),
      doc.resolve(randomPosition(c, doc))
    ).toJSON();
  return near(randomPosition(c, doc)).toJSON();
}

const ACTS = [
  (c) => ({ act: 'type', text: typed(c) }),
  (c) => ({ act: 'type', text: typed(c) }),
  (c) => ({ act: 'type', text: c.pick(WORDS) + c.pick(SPACES) }),
  () => ({ act: 'enter' }),
  (c) => ({ act: 'paste', text: typed(c) }),
  (c) => ({ act: 'apply', href: c.pick(HREFS) }),
  (c) => ({
    act: 'label',
    href: c.pick(HREFS),
    text: c.is(0.3) ? '' : randomText(c) + typed(c),
  }),
  () => ({ act: 'remove' }),
  () => ({ act: 'undo' }),
  () => ({ act: 'redo' }),
  () => ({ act: 'select' }),
  () => ({ act: 'marks' }),
  (c) => ({ act: 'wait', text: '', at: c.pick([100, 499, 501, 900]) }),
];

/**
 * Whether a component is in a line. The original doesn't count where it starts and ends, and puts the link of an address
 * that someone types after it beside that address.
 */
export const hasComponent = (line) =>
  line.children.some((node) => node.type === schema.nodes.mdx_span);

/** A document, what is selected in it, and what someone does. */
export function randomSession(c) {
  const doc = document(c);
  const selected = selection(c, doc);
  let now = editor(doc, selected);
  const acts = [];
  let time = 1000;
  for (let i = 4 + c.below(12); i > 0; i--) {
    const act = {
      text: '',
      href: '',
      selection: {},
      marks: [],
      at: 0,
      ...c.pick(ACTS)(c),
    };
    if (
      hasComponent(now.selection.$from.parent) &&
      (act.act === 'type' || act.act === 'enter')
    )
      continue;
    time += act.at;
    act.at = time;
    if (act.act === 'select') act.selection = selection(c, now.doc);
    if (act.act === 'marks')
      act.marks = randomMarks(c).map((mark) => mark.toJSON());
    now = after(now, act);
    acts.push(act);
  }
  return [doc.toJSON(), selected, acts];
}

const plugins = [history.history(), autoLink()];
const editor = (doc, selected) =>
  EditorState.create({
    doc,
    selection: Selection.fromJSON(doc, selected),
    plugins,
  });

const enter = fontSize.keepFontSizeOnEnter(
  commands.chainCommands(
    lists.splitListItem(schema.nodes.list_item),
    commands.baseKeymap.Enter
  )
);

/** The editor after something was done. What doesn't apply changes nothing. */
function after(now, { act, text, href, selection: selected, marks, at }) {
  const real = Date.now;
  Date.now = () => at;
  try {
    let next = now;
    const dispatch = (tr) => (next = next.apply(tr));
    const target = linkTarget(now.selection);
    if (act === 'type') dispatch(now.tr.insertText(text));
    if (act === 'paste')
      dispatch(now.tr.insertText(text).setMeta('uiEvent', 'paste'));
    if (act === 'enter') enter(now, dispatch);
    if (act === 'undo' || act === 'redo') history[act](now, dispatch);
    if (act === 'select')
      dispatch(now.tr.setSelection(Selection.fromJSON(now.doc, selected)));
    if (act === 'marks')
      dispatch(
        now.tr.setStoredMarks(
          marks.map((mark) => model.Mark.fromJSON(schema, mark))
        )
      );
    if (target && act === 'apply') dispatch(applyLink(now, target, href));
    if (target && act === 'label') dispatch(applyLink(now, target, href, text));
    if (target && act === 'remove') dispatch(removeLink(now, target));
    return next;
  } finally {
    Date.now = real;
  }
}

/** What can be seen of an editor. */
function seen(now) {
  const { doc, selection: selected, storedMarks } = now;
  const target = linkTarget(selected);
  return {
    doc: doc.toJSON(),
    selection:
      selected instanceof AllSelection
        ? ['all', 0, 0]
        : [
            selected instanceof NodeSelection ? 'node' : 'text',
            selected.anchor,
            selected.head,
          ],
    marks: storedMarks && storedMarks.map((mark) => mark.toJSON()),
    allows: !!linkSelection(selected),
    target: target
      ? [
          target.from,
          target.to,
          target.href ?? '',
          linkText(now, target) ?? null,
        ]
      : null,
    undo: [history.undoDepth(now) > 0, history.redoDepth(now) > 0],
  };
}
/** What can be seen after each thing that was done. */
export function replay(doc, selected, acts) {
  let now = editor(model.Node.fromJSON(schema, doc), selected);
  return acts.map((act) => seen((now = after(now, act))));
}

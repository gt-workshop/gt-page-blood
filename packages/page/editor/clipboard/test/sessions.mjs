// What someone pastes into the editor of the original, step by step, and what its menu does with the clipboard.
import {
  history,
  model,
  schema,
  state,
} from '../../../../doc/test/original.mjs';
import {
  randomDocument,
  randomMarks,
  randomSlice,
  randomText,
} from '../../../../doc/test/random.mjs';
import { hasComponent } from '../../links/test/sessions.mjs';
import { redo, undo } from '../../links/test/theirs.mjs';
import { randomSelection } from '../../test/selections.mjs';
import { seenOf } from '../../test/steps.mjs';
import { Pasting } from './theirs.mjs';

const { Fragment, Slice } = model;
const { Selection } = state;

const ADDRESSES = [
  ...['https://example.org/guide', 'http://a.b', 'HTTPS://EXAMPLE.ORG/A'],
  ...['example.org/docs?q=a#b', 'www.example.com', 'example.org/notes.md'],
  ...['https:/example.org/a.md', 'https:///example.org', 'https:/'],
  ...['mailto:a@b.cd', 'a@b.cd', 'javascript:alert(1)', 'tel:123', '//a.b'],
  ...['https://github.com/owner/repo', 'https://gt.page/https://a.bc/d.md'],
  ...['https://example.org/a_b_c', 'https://example.org/*a*', 'notes.md', 'x'],
];
const MARKDOWN = [
  ...['# Notes', '- a\n- b', '**b**', '`c`', '> q', '1. a\n2. b', '---'],
  ...['| a | b |\n| - | - |\n| 1 | 2 |', '<Box>\n\na\n\n</Box>', 'a\\\nb'],
  ...['[a](https://b.c)', '![x](a.png)', '```js\na\n```', 'a _b_ c', '~~d~~'],
  ...['Use <Kbd>K</Kbd>.', 'import a from "b"', '{a}', '<Broken>{', '<br />'],
  ...['a', 'b c', 'one *two', '2 < 3', '#tag', '- [ ] todo', 'Title\n===', ''],
  ...['é **漢字** 😀', '# 😃\n\n> “é”', '- 漢\n  - 😀 x'],
];
const HTML = [
  ...['<b>Hill</b>', '<p data-pm-slice="1 1 []">a</p>', '<a href="x">a</a>'],
  ...['<pre><code>a</code></pre>', '<div style="white-space: pre">a</div>'],
  ...['<div style="white-space:pre-wrap"><em>a</em></div>', '<PRE>a</PRE>'],
  ...['<p style="white-space: preserve">a</p>', '<p>data-pm-slice =</p>', ' '],
];
const ENDS = ['', '', '', ' ', '\n', '\r\n', '\u00a0', '\u2028'];

const address = (c) => c.pick(ENDS) + c.pick(ADDRESSES) + c.pick(ENDS);
const markdown = (c) => {
  let text = c.pick(MARKDOWN);
  while (c.is(0.4)) text += c.pick(['\n\n', '\n', ' ']) + c.pick(MARKDOWN);
  return text;
};
const list = (c) => {
  let text = '';
  do
    text +=
      c.pick(['', '', '# Link', ' #']) +
      c.pick(['', ...ADDRESSES]) +
      c.pick(['\r\n', '\n', '\r', '']);
  while (c.is(0.4));
  return text;
};
const plain = (c) => c.pick([address, markdown, markdown, randomText])(c);

/** What a program puts on the clipboard, by format. */
function randomFormats(c) {
  const formats = {};
  const put = (share, name, make) => {
    if (c.is(share)) formats[name] = make(c);
  };
  put(0.9, 'text/plain', plain);
  put(0.25, 'text/html', () => c.pick(HTML) + c.pick(['', '', c.pick(HTML)]));
  put(0.1, 'text/uri-list', list);
  put(0.05, 'text/markdown', markdown);
  put(0.05, 'text/mdx', markdown);
  return formats;
}
/** What the view makes of it, which is nothing without HTML or a text: often a few whole blocks or a picture. */
function randomPasted(c, formats) {
  if (!['html', 'plain', 'uri-list'].some((name) => formats[`text/${name}`]))
    return undefined;
  const { title, paragraph, image, horizontal_rule } = schema.nodes;
  const line = () =>
    c
      .pick([paragraph, paragraph, title])
      .create(null, c.is(0.2) ? null : schema.text(randomText(c)));
  if (c.is(0.1)) return Slice.empty;
  if (c.is(0.2))
    return new Slice(Fragment.from(image.create({ src: 'a.png' })), 0, 0);
  if (c.is(0.1))
    return new Slice(Fragment.from(horizontal_rule.create()), 0, 0);
  if (c.is(0.3)) {
    const lines = Fragment.from([line(), ...(c.is(0.5) ? [line()] : [])]);
    return c.is(0.5) ? Slice.maxOpen(lines) : new Slice(lines, 0, 0);
  }
  return randomSlice(c, randomDocument(c));
}
/** A document, now and then with nothing but a title or a line. */
function randomPage(c) {
  if (c.is(0.8)) return randomDocument(c);
  const text = c.is(0.2) ? null : schema.text(randomText(c), randomMarks(c));
  return schema.node(
    'doc',
    null,
    schema.node(c.pick(['title', 'paragraph', 'heading']), null, text)
  );
}

/** What a step needs to know, by its name. Nothing when it can't be taken now. */
const STEPS = {
  select: (c, { state: { doc } }) => ({
    selection: randomSelection(c, doc).toJSON(),
  }),
  // Ours puts the link of an address that someone types there in another place, see `hasComponent`.
  type: (c, now) =>
    hasComponent(now.state.selection.$from.parent)
      ? undefined
      : { text: randomText(c) },
  undo: () => ({}),
  redo: () => ({}),
  copy: () => ({}),
  wait: (c) => ({ at: c.pick([50, 200, 1000]) }),
  load: () => ({}),
  'find nothing': () => ({}),
  paste(c) {
    const formats = randomFormats(c);
    // An empty slice is null in JSON, which would be none here.
    const slice = randomPasted(c, formats);
    return {
      formats,
      slice: slice ? (slice.toJSON() ?? {}) : null,
      isOn: c.is(0.1),
    };
  },
  command: (c, { state: { selection } }) => ({
    text: c.pick([
      'paste',
      'paste',
      'pastePlain',
      ...(selection.empty ? [] : ['cut', 'copy']),
    ]),
  }),
  answer: (c) => ({
    formats: randomFormats(c),
    isOn: c.is(0.9),
    hasFocus: c.is(0.95),
  }),
};
const NOTHING = {
  ...{ text: '', at: 0, isOn: false, hasFocus: true },
  ...{ selection: {}, formats: {}, slice: null },
};

const QUICK = [
  'select',
  'select',
  'type',
  'undo',
  'redo',
  'copy',
  'wait',
  'find nothing',
];
const PASTING = ['paste', 'paste', 'paste', 'paste', 'paste'];
/** The names of what someone does. Until `load` nothing can read Markdown yet, and the original can't wait for anything. */
function* names(c, isCold, page) {
  if (isCold) {
    yield* ['select', 'paste'];
    while (c.is(0.5)) yield c.pick([...QUICK, 'paste', 'paste']);
  }
  yield 'load';
  for (let i = isCold ? 2 : 6 + c.below(12); i > 0; i--) {
    // The browser may ask first, and meanwhile the person goes on.
    if (page.copies.length && c.is(0.7)) yield 'answer';
    else
      yield c.pick([
        ...QUICK,
        ...PASTING,
        ...(page.copies.length ? [] : ['command', 'command', 'command']),
      ]);
  }
}

/** A document, what is selected in it, what someone may do, and what they do. `clipboard` is the original's. */
export async function randomSession(c, clipboard, isCold) {
  const doc = randomPage(c);
  const may = { isMac: c.is(0.5), isLinked: c.is(0.1) };
  const selected = randomSelection(c, doc).toJSON();
  const page = new Pasting(doc, selected, may, clipboard);
  const [steps, seen] = [[], []];
  for (const act of names(c, isCold, page)) {
    const how = STEPS[act](c, page.view);
    if (!how) continue;
    const step = { ...NOTHING, act, ...how };
    page.asks = [];
    let isDone = does(page, step);
    if (isDone instanceof Promise) isDone = await isDone;
    steps.push(step);
    seen.push({ is_done: isDone ?? true, ...shown(page, step) });
  }
  return { session: [doc.toJSON(), selected, may, steps], seen };
}

/** Takes a step, and says whether it was for anything, if that isn't sure. */
function does(page, { act, ...step }) {
  const { view } = page;
  const { doc, tr } = view.state;
  switch (act) {
    case 'select':
      return view.dispatch(
        tr.setSelection(Selection.fromJSON(doc, step.selection))
      );
    case 'type':
      return view.dispatch(tr.insertText(step.text));
    case 'undo':
      return undo(view.state, view.dispatch);
    case 'redo':
      return redo(view.state, view.dispatch);
    case 'wait':
      return void (page.now += step.at);
    case 'paste':
      return page.paste(
        step.formats,
        step.slice && Slice.fromJSON(schema, step.slice),
        step.isOn
      );
    case 'load':
      return page.clipboard
        .loadMarkdown()
        .then(() => new Promise((done) => setImmediate(done, true)));
    case 'find nothing':
      page.fallback?.();
      page.fallback = undefined;
      return;
    case 'command':
      return page.command(step.text);
    case 'answer':
      return page
        .answer(step.formats, step.isOn, step.hasFocus)
        .then(() => true);
  }
}
function shown({ view, asks, hasProblem, clipboard }, { act }) {
  const { selection, storedMarks } = view.state;
  return {
    ...{ ...seenOf(view), asks, problem: hasProblem },
    marks: storedMarks && schema.text('x', storedMarks).toJSON(),
    can: [history.undoDepth(view.state) > 0, history.redoDepth(view.state) > 0],
    copied:
      act === 'copy'
        ? clipboard.openCopiedParagraph(selection.content(), view).toJSON()
        : null,
  };
}

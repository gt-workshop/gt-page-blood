// Pastes the same things into both editors, and gives the menu's commands for the clipboard. After every step both say the
// same, and both have asked their view for the same. What only a browser can do, such as reading HTML, is left out here.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import * as warm from '../../../../apps/page/src/editor/clipboard.ts';
import { clipboardErrors } from '../../../../apps/page/src/editor/errors.ts';
import { formatMessage } from '../../../../apps/page/src/editor/locale.ts';
import {
  Chance,
  randomDocument,
  randomMarks,
  randomSlice,
  randomText,
  seed,
} from '../../../doc/test/random.mjs';
import { Both, PLATFORMS, randomSelection, usual } from './both.mjs';
import { history, model, schema, state } from './original.mjs';
import { ours } from './ours.mjs';

const { Fragment, Slice } = model;
const { AllSelection } = state;

const json = (value) => JSON.parse(JSON.stringify(value));

const ADDRESSES = [
  ...['https://example.org/guide', 'http://a.b', 'HTTPS://EXAMPLE.ORG/A'],
  ...['example.org/docs?q=a#b', 'www.example.com', 'example.org/notes.md'],
  ...['https:/example.org/a.md', 'https:///example.org', 'https:/'],
  ...['mailto:a@b.cd', 'a@b.cd', 'javascript:alert(1)', 'tel:123', '//a.b'],
  ...['https://github.com/owner/repo', 'https://docs.google.com/document/d/a'],
  ...['https://example.org/a_b_c', 'https://example.org/*a*', 'notes.md', 'x'],
];
const MARKDOWN = [
  ...['# Notes', '- a\n- b', '**b**', '`c`', '> q', '1. a\n2. b', '---'],
  ...['| a | b |\n| - | - |\n| 1 | 2 |', '<Box>\n\na\n\n</Box>', 'a\\\nb'],
  ...['[a](https://b.c)', '![x](a.png)', '```js\na\n```', 'a _b_ c', '~~d~~'],
  ...['Use <Kbd>K</Kbd>.', 'import a from "b"', '{a}', '<Broken>{', '<br />'],
  ...['a', 'b c', 'one *two', '2 < 3', '#tag', '- [ ] todo', 'Title\n===', ''],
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

/** What prosemirror-view does with a slice that no plugin has handled. */
function pasteUsually(view, slice, isPlain) {
  if (!slice) return false;
  const { content, openStart, openEnd } = slice;
  const isSingle = !openStart && !openEnd && content.childCount === 1;
  const { tr } = view.state;
  if (isSingle) tr.replaceSelectionWith(content.firstChild, isPlain);
  else tr.replaceSelection(slice);
  view.dispatch(
    tr.scrollIntoView().setMeta('paste', true).setMeta('uiEvent', 'paste')
  );
  return true;
}

/** Both editors, with a view that only notes what it's asked for, and a clipboard that answers when it's told to. */
class Pasting extends Both {
  constructor(document, platform, { isLinked, clipboard }) {
    super(document, platform);
    Object.assign(this, { isLinked, clipboard, asks: [], hasFocus: true });
    ours.setFocus(this.ours, true);
    const ask = (name) => (what) => !!this.asks.push(name + what);
    Object.assign(this.view, {
      hasFocus: () => this.hasFocus,
      pasteHTML: ask('html '),
      pasteText: ask('text '),
      dom: { ownerDocument: { execCommand: ask('') } },
    });
    // In a browser the document is another one after that, and what waited for Markdown behind it has no place there.
    Object.defineProperty(this.view, 'isDestroyed', {
      get: () => this.asks.length > 0,
    });
  }
  /** Looks for a document behind an address, if ours can. `fallback` pastes the address after all. */
  open = (text, fallback) => {
    if (!ours.canOpen(text)) return false;
    Object.assign(this, { fallback, isOpening: true });
    return true;
  };
  /** Lets ours do something, and compares what the views of both were asked for since the last time. */
  own(act) {
    // The toolbar doesn't know about Google Docs yet.
    ours.setLinked(this.ours, this.isLinked);
    const done = act();
    ours.setLinked(this.ours, false);
    assert.deepEqual(
      done.asks.filter((one) => one !== 'focus'),
      this.asks
    );
    assert.equal(done.isOpening, this.isOpening);
    Object.assign(this, { asks: [], isOpening: false });
    return done;
  }
  paste(formats, slice, isPlain) {
    const data = { getData: (name) => formats[name] ?? '' };
    this.isOpening = false;
    const isHandled =
      this.clipboard.pasteMarkdown(
        this.view,
        data,
        isPlain,
        this.isLinked,
        this.open
      ) ||
      this.clipboard.pasteSlice(this.view, slice ?? Slice.empty) ||
      pasteUsually(this.view, slice, isPlain);
    // An empty slice is null in JSON, which would be none here.
    const given = slice && (json(slice) ?? {});
    const done = this.own(() =>
      ours.paste(this.ours, data.getData, given, isPlain, usual)
    );
    assert.equal(done.isHandled, isHandled);
    this.load ??= done.jobs[0];
  }
  /** Gives a command of the menu. What it gives back lets the browser answer. */
  command(action, formats, { isRefused, isOld }) {
    const asked = Promise.withResolvers();
    const answer = async (value) => {
      await asked.promise;
      if (isRefused) throw new Error('Permission denied');
      return value;
    };
    const item = {
      types: Object.keys(formats),
      getType: async (name) => new Blob([formats[name]]),
    };
    const clipboard = {
      readText: () => answer(formats['text/plain'] ?? ''),
      ...(!isOld && { read: () => answer([item]) }),
    };
    Object.defineProperty(globalThis, 'navigator', {
      value: { clipboard },
      configurable: true,
    });
    this.isOpening = false;
    const original = this.clipboard.clipboardAction(
      this.view,
      action,
      this.isLinked,
      this.open
    );
    const { jobs } = this.own(() => ours.command(this.ours, action, usual));
    return async () => {
      asked.resolve();
      this.isOpening = false;
      const isDone = await original;
      if (jobs.length) {
        const read = (name) =>
          isOld && name !== 'text/plain' ? '' : (formats[name] ?? '');
        const done = this.own(() =>
          ours.finish(this.ours, jobs[0], read, isRefused, usual)
        );
        this.load ??= done.jobs[0];
      }
      const keys = this.original.shortcut(
        { cut: 'X', copy: 'C' }[action] ?? 'V',
        action === 'pastePlain'
      );
      const problem = formatMessage(clipboardErrors[action], { keys });
      assert.equal(this.ours.editor.problem, isDone ? '' : problem);
    };
  }
  /** The address that was pasted last has no document behind it. */
  findNothing() {
    this.isOpening = false;
    this.fallback?.();
    this.fallback = undefined;
    this.own(() => ours.findNothing(this.ours, usual));
  }
  /** Lets both load what reads Markdown, if they want to. */
  async read() {
    if (!this.load) return;
    await this.clipboard.loadMarkdown();
    await setImmediate();
    const { load } = this;
    this.load = undefined;
    this.own(() => ours.finish(this.ours, load, () => '', false, usual));
  }
}

/** What someone does, in both. `say` tells a failure more about it. */
const ACTIONS = {
  select(c, both) {
    const { doc } = both.state;
    both.select(c.is(0.2) ? new AllSelection(doc) : randomSelection(c, doc));
  },
  type(c, both, say) {
    const text = randomText(c);
    say(text);
    both.view.dispatch(both.state.tr.insertText(text));
    ours.typeText(both.ours, text, usual);
  },
  undo(c, both) {
    const isMac = both.platform === 'Mac';
    const key = {
      key: 'z',
      code: 90,
      shift: false,
      alt: false,
      ctrl: !isMac,
      meta: isMac,
    };
    history.undo(both.state, both.view.dispatch);
    ours.key(both.ours, key, () => false, usual);
  },
  copy(c, both) {
    const slice = both.clipboard.openCopiedParagraph(
      both.state.selection.content(),
      both.view
    );
    assert.deepEqual(ours.copied(both.ours), json(slice));
  },
  paste(c, both, say) {
    const formats = randomFormats(c);
    const given = [formats, randomPasted(c, formats), c.is(0.1)];
    say(JSON.stringify(given));
    both.paste(...given);
  },
  findNothing: (c, both) => both.findNothing(),
};
const QUICK = ['select', 'select', 'type', 'undo', 'copy', 'findNothing'];

/** Does random things in random documents, and compares both after each of them. */
async function compare(count, steps, prepare, go) {
  let done = 0;
  for (let i = 0; i < count; i++) {
    const own = (seed + i * 7919) >>> 0;
    const c = new Chance(own);
    const both = new Pasting(randomPage(c), c.pick(Object.keys(PLATFORMS)), {
      isLinked: c.is(0.1),
      ...(await prepare(i)),
    });
    const said = [];
    let before = both.state;
    const act = (names) => {
      const name = c.pick(names);
      said.push(name);
      before = both.state;
      ACTIONS[name](c, both, (more) => said.push(more));
      both.compare();
      done++;
    };
    try {
      for (let n = 0; n < steps; n++) {
        both.wait(c.pick([50, 200, 1000]));
        await go(c, both, act, said);
        both.compare();
      }
    } catch (error) {
      const shown = [
        said.join(' '),
        JSON.stringify(before.selection),
        JSON.stringify(before.doc),
        error.message,
      ];
      throw new Error(`Run it again with SEED=${own}\n${shown.join('\n')}`, {
        cause: error,
      });
    }
  }
  console.log(`${done} steps`);
}
const times = Number(process.env.TIMES ?? 1);

test('pastes and the commands of the menu do the same', async () => {
  await warm.loadMarkdown();
  await compare(
    400 * times,
    12,
    () => ({ clipboard: warm }),
    async (c, both, act, said) => {
      if (!both.isReading) ours.readMarkdown(both.ours, usual);
      both.isReading = true;
      if (c.is(0.7)) return act([...QUICK, 'paste', 'paste', 'paste', 'paste']);
      // The browser may ask first, and meanwhile the person goes on.
      const { empty } = both.state.selection;
      const action = c.pick([
        'paste',
        'paste',
        'pastePlain',
        ...(empty ? [] : ['cut', 'copy']),
      ]);
      const how = { isRefused: c.is(0.1), isOld: c.is(0.1) };
      const formats = randomFormats(c);
      said.push(action, JSON.stringify([formats, how]));
      const answer = both.command(action, formats, how);
      while (c.is(0.2)) act(QUICK);
      both.hasFocus = c.is(0.95);
      ours.setFocus(both.ours, both.hasFocus);
      await answer();
      both.hasFocus = true;
      ours.setFocus(both.ours, true);
    }
  );
});

test('the first Markdown waits for what reads it in both', async () => {
  const path = '../../../../apps/page/src/editor/clipboard.ts';
  await compare(
    250 * times,
    1,
    // A copy of the original that hasn't read anything yet.
    async (i) => ({ clipboard: await import(`${path}?cold=${seed}-${i}`) }),
    async (c, both, act) => {
      act(['select']);
      act(['paste']);
      while (c.is(0.4)) act([...QUICK, 'paste']);
      await both.read();
      both.compare();
      act(['paste']);
    }
  );
});

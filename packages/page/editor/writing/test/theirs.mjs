// The original's page with a document that somebody writes: its statistics, its notes, and the fixes of ChatGPT in them.
// Only the view of the document is a stand-in, and the worker is part of this process.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AS_APP, SOURCE, original } from '../../../test/original.mjs';
import {
  Screen,
  canPress,
  element,
  eventOn,
  textOf,
  within,
} from '../../../test/react.mjs';

/** How long a worker needs for everything, in both versions. */
export const WORK_MS = 5;
const calm = { body: { nodeType: 1 }, documentElement: { style: {} } };
globalThis.PAPER = {
  ...calm,
  addEventListener() {},
  removeEventListener() {},
  getSelection: () => ({ isCollapsed: true }),
};
globalThis.Element = class {};
globalThis.window.matchMedia = () => ({ matches: false });
globalThis.ResizeObserver = class {
  observe() {}
  disconnect() {}
};

const VIEW = fileURLToPath(new URL('view.mjs', import.meta.url));
const standInForView = {
  name: 'view',
  setup({ onResolve }) {
    onResolve({ filter: /^prosemirror-view$/ }, ({ path, importer }) => {
      if (importer !== VIEW) return { path: VIEW };
      const own = createRequire(join(SOURCE, 'main.tsx')).resolve(path);
      return { path: own.replace(/\.cjs$/, '.js') };
    });
  },
};
/**
 * The original tries a fix again when its paragraph was touched, and hides it until then. Ours does that when the checks
 * read something else there, so a fix doesn't go away because of a word in bold.
 */
const sameParagraphs = {
  name: 'paragraphs',
  setup({ onLoad }) {
    onLoad({ filter: /\/editor\/fixes\.ts$/ }, ({ path }) => {
      const source = readFileSync(path, 'utf8');
      const contents = source.replace(
        'a.parent === b.parent',
        'globalThis.textToCheck(a.parent) === globalThis.textToCheck(b.parent)'
      );
      assert.notEqual(contents, source);
      return { contents, loader: 'ts' };
    });
  },
};
globalThis.textToCheck = (paragraph) => {
  let text = '';
  paragraph.forEach(({ isText, marks, textContent }) => {
    const isClosed =
      !isText ||
      marks.some(({ type }) => /^(code|mdx_inline)$/.test(type.name));
    text += isClosed ? `\uFFFC${textContent}\uFFFC` : textContent;
  });
  return text;
};

const page = await original(
  `
export { undo, redo } from 'prosemirror-history';
export { EditorView } from 'prosemirror-view';
export { createAnalyzer } from '../grading/analyze';
export { valueRanges } from '../grading/values';
export { readYaml } from '../grading/yaml';
export { defaultSettings } from '../library/settings';
export { ChatGPTMark } from '../workspace/BrandMarks';
export { fixSession } from './fixes';
export { UserError } from './locale';
export { default as Page } from './Page';`,
  {
    folder: 'editor',
    define: { ...AS_APP, document: 'globalThis.PAPER' },
    plugins: [standInForView, sameParagraphs],
  }
);
export const { UserError, fixSession } = page;

globalThis.Worker = class {
  #view = page.EditorView.last;
  #analyzer = page.createAnalyzer((reply) => this.#say(reply));
  #graded;
  #say(data, ms = WORK_MS) {
    setTimeout(() => this.isOver || this.onmessage({ data }), ms);
  }
  postMessage(data) {
    const { doc } = this.#view.state;
    if (!data.blocks) {
      this.#graded = doc;
      return this.#analyzer.update(data);
    }
    // With other settings the original reads a document that it has just graded once more, if somebody undid an edit in a block
    // with data before that was graded. Ours never reads the same document twice, so its grade comes sooner.
    const ms = doc === this.#graded ? 0 : WORK_MS;
    this.#say(
      data.blocks.map((one) => page.valueRanges(one, page.readYaml)),
      ms
    );
  }
  terminate() {
    this.isOver = true;
  }
};

export class Theirs {
  /** `suggestFixes` is a session of the original's, or nothing without ChatGPT. */
  constructor(content, suggestFixes) {
    this.props = {
      doc: { id: 'a', title: '', content },
      panel: true,
      onPanel: (panel) => this.#change({ panel }),
      writingWidth: 300,
      onWritingWidth() {},
      onChange() {},
      settings: page.defaultSettings,
      onSettings: (settings) => this.#change({ settings }),
      suggestFixes,
      fixIcon: element(page.ChatGPTMark),
    };
    this.screen = new Screen(() => element(page.Page, this.props), {
      measures: () => true,
    });
    this.screen.change();
    this.view = page.EditorView.last;
  }
  #change(props) {
    this.props = { ...this.props, ...props };
    this.screen.change();
  }
  close = () => this.screen.close();

  edit({ kind, from, to, text, mark }) {
    const { state, dispatch } = this.view;
    const { tr } = state;
    if (kind === 'undo' || kind === 'redo') page[kind](state, dispatch);
    else if (kind === 'type') dispatch(tr.insertText(text, from, to));
    else if (kind === 'erase') dispatch(tr.delete(from, to));
    else if (kind === 'split') dispatch(tr.split(from));
    else dispatch(tr.addMark(from, to, state.schema.marks[mark].create()));
  }
  /** The marks in the document, each with the place of its finding among the notes. */
  marks = () => this.#marks().map(({ issue: _, ...mark }) => mark);
  #marks() {
    const { state } = this.view;
    const plugin = state.plugins.find(({ key }) => key.startsWith('gt-grader'));
    const { decorations, issues, resolved } = plugin.getState(state);
    // A finding whose fix was accepted has no note any more.
    const shown = issues.filter((issue) => issue !== resolved);
    return decorations
      .find()
      .map(({ from, to, type, spec: { issue } }) => ({
        from,
        to,
        name: type.attrs.class.replace('gt-issue gt-', ''),
        note: shown.indexOf(issues[issue]),
        issue,
      }))
      .sort((a, b) => a.from - b.from || a.to - b.to || a.note - b.note);
  }
  /** Clicks on the mark with this place among them, or beside all marks. */
  click(index) {
    const mark = this.#marks()[index];
    this.view.click(mark?.from, mark?.issue);
  }
  state() {
    const { doc, selection } = this.view.state;
    return { doc: doc.toJSON(), selection: [selection.from, selection.to] };
  }

  html = () => this.screen.html();
  #part = (name) => this.screen.find(({ props }) => props.className === name);
  #inside(name, is) {
    const part = this.#part(name);
    return part ? within([part]).filter(is) : [];
  }
  /** What can be pressed in the element with this class. */
  controls = (name) =>
    this.#inside(name, canPress).map(
      (node) => node.props['aria-label'] ?? textOf(node)
    );
  press(name, index) {
    const node = this.#inside(name, canPress)[index];
    if (node.props.role === 'switch') node.props.onChange(eventOn(node));
    else node.props.onClick(eventOn(node));
    this.screen.html();
  }
  /** The two handles for hard sentences, with how far they go, while they are on the screen. */
  handles = () =>
    this.#inside('doc-stats', ({ props }) => props.type === 'range').map(
      ({ props }) => props
    );
  slide(index, grade) {
    this.handles()[index].onChange({ currentTarget: { valueAsNumber: grade } });
    this.screen.html();
  }
  closePopup() {
    this.#part('writing').props.onToggle({ newState: 'closed' });
    this.screen.html();
  }
}

// The clipboard of the original, in a page without a browser.
import { createIntegrations } from '../../../../../apps/page/src/library/integrations.ts';
import { model } from '../../../../doc/test/original.mjs';
import { Page } from '../../links/test/theirs.mjs';

const { Slice } = model;
const { resolve } = createIntegrations();
Object.defineProperty(globalThis, 'navigator', {
  value: globalThis.computer,
  configurable: true,
});

/** A page with a document in which someone pastes. `clipboard` is the file of the original. */
export class Pasting extends Page {
  /** Whether the last command for the clipboard didn't work. */
  hasProblem = false;
  /** Pastes the last address after all, when there is no document behind it. */
  fallback;
  /** Says later whether the last command worked. */
  works;

  constructor(doc, selection, { isLinked }, clipboard) {
    super(doc, selection, { canEdit: true, canCopy: true });
    Object.assign(this, { clipboard, isLinked });
    const ask = (what) => !!this.asks.push(what);
    const later = () =>
      new Promise((done, fail) => this.copies.push({ done, fail }));
    const { view } = this;
    Object.assign(view, {
      dom: { ownerDocument: { execCommand: ask } },
      pasteHTML: (html) => ask(`paste as HTML ${html}`),
      pasteText: (text) => ask(`paste ${text}`),
    });
    // In a browser the document is another one after that, and what waited for Markdown behind it has no place there.
    const isPasted = () => this.asks.some((what) => what.startsWith('paste '));
    Object.defineProperty(view, 'isDestroyed', { get: isPasted });
    Object.assign(globalThis.computer.clipboard, {
      read: async () => {
        ask('read');
        const formats = await later();
        const getType = async (name) => ({ text: async () => formats[name] });
        return [{ types: Object.keys(formats), getType }];
      },
      async readText() {
        ask('read text');
        return (await later())['text/plain'] ?? '';
      },
    });
  }
  /** Looks for a document behind an address. */
  open = (text, fallback) => {
    if (!resolve(text)) return false;
    this.fallback = fallback;
    return !!this.asks.push('open file');
  };

  /** Pastes something, of which the browser makes a slice, or nothing. Says whether anything happens. */
  paste(formats, slice, isPlain) {
    const { clipboard, view, isLinked, open } = this;
    const data = { getData: (name) => formats[name] ?? '' };
    return (
      clipboard.pasteMarkdown(view, data, isPlain, isLinked, open) ||
      clipboard.pasteSlice(view, slice ?? Slice.empty) ||
      this.#pasteUsually(slice, isPlain)
    );
  }
  /** What prosemirror-view does with a slice that no plugin has handled. */
  #pasteUsually(slice, isPlain) {
    if (!slice) return false;
    const { content, openStart, openEnd } = slice;
    const isSingle = !openStart && !openEnd && content.childCount === 1;
    const { tr } = this.view.state;
    if (isSingle) tr.replaceSelectionWith(content.firstChild, isPlain);
    else tr.replaceSelection(slice);
    tr.scrollIntoView().setMeta('paste', true).setMeta('uiEvent', 'paste');
    this.view.dispatch(tr);
    return true;
  }
  /** Gives a command of the menu. What it has to read comes with `answer`. */
  command(action) {
    const { clipboard, view, isLinked, open } = this;
    this.hasProblem = false;
    this.works = clipboard.clipboardAction(view, action, isLinked, open);
  }
  /** Lets the browser read the clipboard, or refuse that. */
  async answer(formats, isAllowed, hasFocus) {
    const { done, fail } = this.copies.shift();
    if (isAllowed) done(formats);
    else fail(new Error('Permission denied'));
    this.hasFocus = hasFocus;
    this.hasProblem = !(await this.works);
    this.hasFocus = true;
  }
}

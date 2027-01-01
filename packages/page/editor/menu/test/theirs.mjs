// The context menu of the original, in a page without a browser.
import '../../../../../tools/bloodjs/test/words.mjs';
import { original } from '../../../test/original.mjs';
import { Screen, element } from '../../../test/react.mjs';
import { Page } from '../../links/test/theirs.mjs';

/** Nothing outside of the menu is one, so that it closes. */
globalThis.Node ??= class {};

/** The menu on a kind of computer. It looks at that when it is loaded. */
async function load(platform) {
  const define = { navigator: 'globalThis.computer' };
  const code = "export { EditorMenu } from './EditorMenu';";
  Object.assign(globalThis.computer, { platform });
  return (await original(code, { folder: 'editor', define })).EditorMenu;
}
const OnWindows = await load('Win32');
const OnMac = await load('MacIntel');

/** The line of the place that someone points at, which ours has too. */
const LINE = { left: 100, right: 100, top: 0, bottom: 20 };

/** A page with a document, whose menu someone can ask for. */
export class Pointed extends Page {
  problem = '';
  /** What `posAtCoords` says, and the number of the note there. */
  hit;
  note;
  /** Whether the browser cuts and copies when it is told to. */
  isAllowed = true;

  constructor(doc, selection, { isMac, ...may }) {
    super(doc, selection, { ...may, canEdit: true });
    const ask = (what) => void this.asks.push(what);
    const later = () =>
      new Promise((done, fail) => this.copies.push({ done, fail }));
    const around = { closest: (is) => this.#closest(is) };
    const { view } = this;
    Object.assign(view, {
      dom: Object.assign(new EventTarget(), {
        parentElement: around,
        querySelectorAll: () => this.headings(),
        ownerDocument: {
          execCommand: (name) => (ask(name), this.isAllowed),
        },
      }),
      posAtCoords: () => ({ ...this.hit }),
      coordsAtPos: () => LINE,
      domAtPos: () => ({ node: { parentElement: around } }),
      pasteText: (text) => (ask(`paste ${text}`), true),
    });
    Object.assign(globalThis.computer.clipboard, {
      read: async () => {
        ask('read');
        const text = await later();
        const getType = async () => ({ text: async () => text });
        return [{ types: ['text/plain'], getType }];
      },
      readText: () => (ask('read text'), later()),
    });
    // What closes the menu from elsewhere in the page.
    globalThis.document = {
      addEventListener: (_, leave) => void (this.leave = leave),
    };
    window.addEventListener = () => {};
    const say = (problem) => void (this.problem = problem);
    const props = {
      view,
      canCopy: may.canCopy,
      onOpenLink: may.hasFiles ? () => ask('open file') : undefined,
      onOpen: () => say(''),
      onLink: () => {
        say('');
        this.rules.button();
      },
      // Ours finds the note by its number, which its own tests are about.
      onIssue() {},
      onError: say,
    };
    this.menu = new Screen(() => element(isMac ? OnMac : OnWindows, props));
    this.menu.html();
  }
  /** Only a passage with a suggestion can be around the place. */
  #closest(is) {
    if (is !== '[data-issue]' || this.note < 0) return null;
    return { at: 0, dataset: { issue: String(this.note) } };
  }

  /** Lets the document hear something, and says whether the browser has nothing to do about it any more. */
  hear(type, props) {
    const event = new Event(type, { cancelable: true });
    Object.assign(event, { shiftKey: false, ctrlKey: false, metaKey: false });
    this.view.dom.dispatchEvent(Object.assign(event, props));
    return event.defaultPrevented;
  }
  /** The form for a link, if the window beside one has it. */
  get form() {
    const shown = this.rules.window()?.props.panel;
    if (!shown?.editing) return null;
    const { from, to, href } = shown.target;
    return [from, to, href ?? ''];
  }
}

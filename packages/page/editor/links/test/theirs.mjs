// The original's page as far as it is about links, with the window beside one, but without a browser.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { schema, state } from '../../../../doc/test/original.mjs';
import { SOURCE, original } from '../../../test/original.mjs';
import { Screen } from '../../../test/react.mjs';

const { EditorState, Selection } = state;
const source = readFileSync(join(SOURCE, 'editor/Page.tsx'), 'utf8');
/** What the page's component keeps to itself. */
function part(pattern) {
  const found = pattern.exec(source);
  if (!found)
    throw new Error(
      `The page of the original has nothing like ${pattern} any more`
    );
  return found[1];
}

globalThis.Element ??= class {};
/** What browsers call `navigator`. */
globalThis.computer = { platform: 'MacIntel', userAgent: '', clipboard: {} };
const theirs = await original(
  `${source.match(/^import [^;]*;$/gm).join('\n')}
export const plugins = [undoHistory, autoLink()];
export { redo, undo };
export function pageOf(view, props) {
  let link;
  const live = { current: props };
  const setLink = (next) => void (link = next);
  const nothing = () => {};
  const [setIssue, setEmphasis, redraw, selectMark, pageFields] = [nothing, nothing, nothing, nothing, nothing];
  return {
    key: ${part(/const linkKey = useEffectEvent\((\([\s\S]*?\n {2}\})\);/)},
    click: ${part(/\n {8}click: (\(view, e\) => \{[\s\S]*?\n {8}\}),/)},
    dispatch: function ${part(/\n {6}dispatchTransaction(\(this: EditorView, tr\) \{[\s\S]*?\n {6}\}),/)},
    edit: ${part(/onLink=\{(\(\) => \{[\s\S]*?\n {14}\})\}/)},
    // The one in the toolbar is off where no link can be, and gives the focus to the document first.
    button() {
      if (!linkTarget(view.state.selection)) return false;
      view.focus();
      this.edit();
      return true;
    },
    window: () => ${part(/\n {8}\{(link && view [^}]*?<LinkPopover[\s\S]*?\n {8}\))\}/)},
  };
}`,
  { folder: 'editor', define: { navigator: 'globalThis.computer' } }
);
export const { redo, undo } = theirs;

/** A page with a document, and what it asked the browser for. */
export class Page {
  asks = [];
  /** The copies that the browser hasn't made yet. */
  copies = [];
  hasFocus = true;
  now = 1000;

  constructor(doc, selection, { canEdit, canCopy, hasFiles, isFramed }) {
    const ask = (what) => void this.asks.push(what);
    const view = {
      state: EditorState.create({
        doc,
        selection: Selection.fromJSON(doc, selection),
        plugins: theirs.plugins,
      }),
      editable: canEdit,
      dom: { querySelectorAll: () => this.headings() },
      updateState: (next) => void (view.state = next),
      dispatch: (tr) => this.rules.dispatch.call(view, tr.setTime(this.now)),
      hasFocus: () => this.hasFocus,
      focus: () => ask('focus document'),
      domAtPos: () => ({
        node: Object.assign(new Element(), { closest: () => null }),
      }),
      posAtDOM: (link) => link.at,
    };
    const linked =
      canEdit && canCopy ? undefined : { readOnly: !canEdit, canCopy };
    const onOpenLink = hasFiles
      ? (href) => ask(`open file ${href}`)
      : undefined;
    this.view = view;
    this.rules = theirs.pageOf(view, {
      linked,
      onOpenLink,
      onChange() {},
      panel: true,
    });
    const field = {
      focus: () => ask('focus field'),
      select: () => ask('select field'),
    };
    // The effect that gives the field the focus looks at `editing` and `manualCopy`. The other one needs a real page.
    const ways = {
      elementFor: () => field,
      measures: (needs) => needs.length === 2,
    };
    this.screen = new Screen(() => this.rules.window() || null, ways);
    // What the browser does for the page, until another one is made.
    globalThis.window = { open: (href) => ask(`open ${href}`) };
    window.top = isFramed ? {} : window;
    globalThis.computer.clipboard.writeText = (text) => {
      ask(`copy ${text}`);
      return new Promise((done, fail) => this.copies.push({ done, fail }));
    };
  }

  /** The window beside a link, if there is one. */
  get window() {
    return this.screen.find(({ props }) => props.className === 'linkbar');
  }
  /** The headings as elements that say when someone goes to one. */
  headings() {
    const found = [];
    this.view.state.doc.descendants((node, pos) => {
      if (
        node.type === schema.nodes.title ||
        node.type === schema.nodes.heading
      )
        found.push(
          Object.assign(new Element(), {
            textContent: node.textContent,
            closest: () => null,
            scrollIntoView: () => this.asks.push(`go to ${pos}`),
          })
        );
      return !node.isTextblock;
    });
    return found;
  }
}

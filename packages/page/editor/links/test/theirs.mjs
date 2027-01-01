// The original's page as far as it is about links, with the window beside one. There is no browser, and no React: the
// functions run by themselves.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { load, schema, state } from '../../test/original.mjs';

const { EditorState, Selection } = state;
const file = fileURLToPath(new URL('../../../../../apps/page/src/editor/Page.tsx', import.meta.url));
const React = createRequire(file)('react');
const source = readFileSync(file, 'utf8');
/** What the page's component keeps to itself. */
function part(pattern) {
  const found = pattern.exec(source);
  if (!found) throw new Error(`The page of the original has nothing like ${pattern} any more`);
  return found[1];
}

globalThis.Element ??= class {};
/** What browsers call `navigator`. */
globalThis.computer = { platform: 'MacIntel', userAgent: '', clipboard: {} };
const original = await load(
  `${source.match(/^import [^;]*;$/gm).join('\n')}
import { OpenLink } from './OpenLink';
import { Popover } from './Surfaces';
import { renderToStaticMarkup } from 'react-dom/server';
export const plugins = [undoHistory, autoLink()];
export { OpenLink, Popover, redo, renderToStaticMarkup, undo };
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
    button: ${part(/onLink=\{(\(\) => \{[\s\S]*?\n {14}\})\}/)},
    window: () => ${part(/\n {8}\{(link && view [^}]*?<LinkPopover[\s\S]*?\n {8}\))\}/)},
  };
}`,
  'MacIntel',
  'links',
  'globalThis.computer',
);

const hooks = React.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;

/** A page with a document, and what it asked the browser for. */
export class Page {
  asks = [];
  /** The copies that the browser hasn't made yet. */
  copies = [];
  hasFocus = true;
  now = 1000;

  constructor(doc, selection, { canEdit, canCopy, hasFiles, isFramed }) {
    const page = this;
    const ask = (what) => void this.asks.push(what);
    this.view = {
      state: EditorState.create({ doc, selection: Selection.fromJSON(doc, selection), plugins: original.plugins }),
      editable: canEdit,
      dom: { querySelectorAll: () => this.headings() },
      updateState: (next) => void (this.view.state = next),
      dispatch: (tr) => this.rules.dispatch.call(this.view, tr.setTime(this.now)),
      hasFocus: () => this.hasFocus,
      focus: () => ask('focus document'),
      domAtPos: () => ({ node: Object.assign(new Element(), { closest: () => null }) }),
      posAtDOM: (link) => link.at,
    };
    const linked = canEdit && canCopy ? undefined : { readOnly: !canEdit, canCopy };
    const onOpenLink = hasFiles ? (href) => ask(`open file ${href}`) : undefined;
    this.rules = original.pageOf(this.view, { linked, onOpenLink, onChange() {}, panel: true });
    // What the browser does for the page, until another one is made.
    globalThis.window = { open: (href) => ask(`open ${href}`) };
    window.top = isFramed ? {} : window;
    computer.clipboard.writeText = (text) => {
      ask(`copy ${text}`);
      return new Promise((done, fail) => page.copies.push({ done, fail }));
    };
  }

  /** The headings as elements that say when someone goes to one. */
  headings() {
    const found = [];
    this.view.state.doc.descendants((node, pos) => {
      if (node.type === schema.nodes.title || node.type === schema.nodes.heading)
        found.push(
          Object.assign(new Element(), {
            textContent: node.textContent,
            closest: () => null,
            scrollIntoView: () => this.asks.push(`go to ${pos}`),
          }),
        );
      return !node.isTextblock;
    });
    return found;
  }

  // The window.

  /** Draws the window, if there is one, as React does after something has happened. */
  draw() {
    const element = this.rules.window() || undefined;
    if (element?.key !== this.shown?.key) this.kept = [];
    this.shown = element;
    this.tree = undefined;
    if (!element) return;
    // State that changes in the meantime is there the next time.
    const effects = [];
    const was = hooks.H;
    hooks.H = remember(this.kept, effects);
    try {
      this.tree = element.type(element.props);
    } finally {
      hooks.H = was;
    }
    const field = this.find((node) => node.type === 'input' && node.props.ref);
    if (field)
      field.props.ref.current = {
        focus: () => this.asks.push('focus field'),
        select: () => this.asks.push('select field'),
      };
    for (const effect of effects) effect();
  }
  /** The first element of the window that is like this. */
  find(is) {
    return this.tree && findIn(this.tree, is);
  }
  html() {
    return this.tree ? original.renderToStaticMarkup(this.tree) : '';
  }
}

/** The first element like this, which may be inside of others. Icons stay closed. */
function findIn(node, is) {
  if (Array.isArray(node)) {
    for (const one of node) {
      const found = findIn(one, is);
      if (found) return found;
    }
    return undefined;
  }
  if (!node?.props) return undefined;
  if (is(node)) return node;
  return findIn(node.type === original.OpenLink ? original.OpenLink(node.props) : node.props.children, is);
}

/** What React keeps for a component from one time to the next. The effect that puts the window in its place needs a page. */
function remember(kept, effects) {
  let i = 0;
  const keep = (make) => (kept[i++] ??= { value: make() });
  return {
    useId: () => keep(() => 'id').value,
    useRef: (current) => keep(() => ({ current })).value,
    useState(first) {
      const own = keep(typeof first === 'function' ? first : () => first);
      return [own.value, (next) => void (own.value = next)];
    },
    useLayoutEffect(effect, needs) {
      const own = keep(() => []);
      const isOther = needs.some((need, at) => need !== own.value[at]);
      own.value = needs;
      // `editing` and `manualCopy`.
      if (isOther && needs.length === 2) effects.push(effect);
    },
  };
}

export const { redo, undo } = original;

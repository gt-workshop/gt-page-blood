// The original as somebody has it on their computer: its page with everything around the editor, and its main process for
// GitHub. Only the editor shows nothing, and the documents are kept here.
import { createGitHub } from '../../../../apps/desktop/src/github.ts';
import {
  createDevice,
  gtPageClientId,
} from '../../../../apps/desktop/src/githubDevice.ts';
import { appOrigin } from '../../../../apps/page/src/library/platform.ts';
import { plain } from '../../test/html.mjs';
import { around } from './world.mjs';
import { AS_APP, original } from '../../test/original.mjs';
import { Screen, element } from '../../test/react.mjs';

/** What the browser has for the page of the original, apart from what runs now. */
const BROWSER = ['window', 'document', 'crypto', 'localStorage'];
const MORE = ['matchMedia', 'ResizeObserver', 'indexedDB'];
const ELEMENTS = ['Node', 'HTMLElement', 'HTMLInputElement'];
/** Some of its libraries look at the browser as soon as they are loaded. */
globalThis.THEIRS = {};
const page = await original(
  `
export { Workspace } from './Workspace';
export { default as Page } from '../editor/Page';
export { kept } from '../library/storage';`,
  {
    folder: 'workspace',
    define: {
      ...AS_APP,
      location: JSON.stringify({
        origin: appOrigin,
        pathname: '/',
        search: '',
        hash: '',
      }),
      ...Object.fromEntries(
        [...BROWSER, ...MORE, ...ELEMENTS].map((name) => [
          name,
          `THEIRS.${name}`,
        ])
      ),
    },
    files: {
      'editor/Page.tsx': `
export default function Page(props) { Page.props = props; return null; }`,
      'library/storage.ts': `
export const historyLimit = 25;
export const kept = new Map();
export const localDocuments = {
  list: async () => [...kept.values()].sort((a, b) => b.updatedAt - a.updatedAt),
  save: async (doc) => void kept.set(doc.id, doc),
  async remove(id, mode, other) {
    if (other) kept.set(other.id, other);
    kept.delete(id);
    return 'removed';
  },
  history: async () => [],
  checkpoint: async () => false,
};`,
    },
  }
);

/** Nobody is signed in to the other accounts. */
const OTHERS = {
  '/chatgpt': { connected: false, pending: false, enabled: true, model: '' },
  '/pangram': { connected: false, pending: false, enabled: false },
};

/** Nobody has rules of their own. */
const noRules = {
  open() {
    const all = () => answer([], () => tx.oncomplete());
    const tx = { objectStore: () => ({ getAll: all }) };
    return answer({ transaction: () => tx, close() {} });
  },
};
function answer(result, then = () => {}) {
  const request = { result };
  queueMicrotask(() => {
    request.onsuccess();
    then();
  });
  return request;
}

class Window extends EventTarget {
  innerWidth = 1440;
  innerHeight = 900;
  open = (url) => void this.opened.push(url);
  matchMedia = (query) => ({
    matches: query.includes('min-width'),
    addEventListener() {},
    removeEventListener() {},
  });
  setInterval(run, ms) {
    const own = {};
    const again = () =>
      (own.timer = setTimeout(() => {
        again();
        run();
      }, ms));
    again();
    return own;
  }
  clearInterval = (own) => clearTimeout(own?.timer);
  constructor(opened) {
    super();
    this.opened = opened;
  }
}

/** What stands for an element. It knows only what is inside of it. */
class Node {
  contains(other) {
    for (let at = other?.own; at; at = at.parent)
      if (at === this.own) return true;
    return false;
  }
  focus() {}
  querySelectorAll = () => [];
}
const nothing = new Proxy(() => {}, {
  get: (_, name) => (name === Symbol.toPrimitive ? () => 0 : nothing),
  set: () => true,
  apply: () => nothing,
});
/** What stands for each element by its place. The original may ask more about them, and hears nothing. */
class Stands {
  #all = new Map();
  for = (own) => {
    const { place } = own;
    if (!this.#all.has(place)) {
      const node = new Node();
      const get = (_, name) => node[name] ?? nothing;
      const shown = new Proxy(node, { get, set: () => true });
      this.#all.set(place, { node, shown });
    }
    const { node, shown } = this.#all.get(place);
    node.own = own;
    return shown;
  };
}

/** The document around its elements, where some of them listen. */
class Page extends EventTarget {
  body = { nodeType: 1 };
  documentElement = { dataset: {}, style: {} };
  querySelector = () => (this.hasDialog() ? {} : null);
  constructor(hasDialog) {
    super();
    this.hasDialog = hasDialog;
  }
  /** Somebody presses an element in it. */
  press(target) {
    const event = new Event('click');
    Object.defineProperty(event, 'target', { value: target });
    this.dispatchEvent(event);
  }
}

export class TheirComputer {
  opened = [];
  copied = [];
  settings = new Map();
  constructor(github, names, documents) {
    this.github = github;
    this.names = names;
    page.kept.clear();
    for (const document of documents) page.kept.set(document.id, document);
  }
  start() {
    this.screen?.close();
    this.main = createGitHub(
      createDevice(gtPageClientId, async (url) => void this.opened.push(url))
    );
    const { settings, names } = this;
    this.window = new Window(this.opened);
    const document = new Page(() => this.screen.hasDialog);
    this.document = document;
    const stands = new Stands();
    globalThis.THEIRS = {
      window: this.window,
      document,
      // None of them is something to write in.
      ...{ Node, HTMLElement: Node, HTMLInputElement: class {} },
      matchMedia: this.window.matchMedia,
      ResizeObserver: class {
        observe() {}
        disconnect() {}
      },
      localStorage: {
        getItem: (name) => settings.get(name) ?? null,
        setItem: (name, text) => void settings.set(name, text),
      },
      crypto: { randomUUID: names.uuid },
      indexedDB: noRules,
    };
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (text) => void this.copied.push(text) },
    });
    this.screen = new Screen(() => element(page.Workspace), {
      // The workspace remembers in such effects what it has drawn last.
      measures: () => true,
      elementFor: stands.for,
      hears: (node) => document.press(stands.for(node)),
    });
    this.screen.html();
  }
  end() {
    this.screen.close();
  }
  /** What the page asks its main process, which hears when the page doesn't wait any more. */
  async ask(url, options) {
    if (url in OTHERS) return Response.json(OTHERS[url]);
    const { signal } = options;
    const stopped = new Promise((_, fail) => {
      if (signal?.aborted) fail(signal.reason);
      signal?.addEventListener('abort', () => fail(signal.reason));
    });
    const request = new Request(appOrigin + url, options);
    return Promise.race([this.main.handle(request), stopped]);
  }

  html = () => plain(around(this.screen.html()));
  controls = () => this.screen.controls();
  fields = () => this.screen.fields();
  press = (name) =>
    name === 'Escape' ? this.screen.dismiss() : this.screen.press(name);
  write = (name, text) => this.screen.write(name, text);
  pressKey = (name, key) => this.screen.pressKey(name, key);
  /** They go into the document, and come back to the window. */
  enter = () => this.document.press(new Node());
  focus = () => void this.window.dispatchEvent(new Event('focus'));
  /** They paste a link, follow one, or write in the document. */
  paste = (url) => page.Page.props.onPasteUrl(url, () => {});
  follow = (href) => page.Page.props.onOpenLink?.(href);
  edit = (content) => page.Page.props.onChange({ content });
  /** The document on the screen, and all that are kept. */
  shown = () => page.Page.props.doc;
  kept = () => [...page.kept.values()].sort(byId);
  /** Its settings for GitHub, without the beginning that all its names have. */
  saved = () => settingsIn(this.settings, 'gt-page-');
}
/** What these settings say about GitHub, by their names after `before`. */
export const settingsIn = (settings, before) =>
  Object.fromEntries(
    [...settings]
      .filter(([name]) => name.startsWith(`${before}github`))
      .map(([name, text]) => [name.slice(before.length), JSON.parse(text)])
      .sort(([a], [b]) => (a < b ? -1 : 1))
  );
export const byId = (a, b) => (a.id < b.id ? -1 : 1);

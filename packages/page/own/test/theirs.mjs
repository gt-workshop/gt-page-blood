// The original, as far as it is about rules and an editor of somebody's own: its hooks, its frame and what its workspace
// does with them. There is no browser, so what it needs of one is made up here.
import { ruleErrors } from '../../../../apps/page/src/remix/errors.ts';
import { original } from '../../test/original.mjs';
import { element, Screen } from '../../test/react.mjs';

const { Workspace } = await original(
  `
import { useState } from 'react';
import { panelWidth } from '../editor/sidebar';
import { documentVersion } from '../library/documents';
import { loadSettings } from '../library/settings';
import Frame from '../remix/Frame';
import { useRevisions } from '../remix/useRevisions';
import { useRules } from '../remix/useRules';
import { workspaceErrors as problems } from './errors';
import { workspace } from './messages.en-US';

function preference(name, fallback) {
  return JSON.parse(localStorage.getItem('gt-page-' + name) ?? 'null') ?? fallback;
}
function remember(name, value) {
  try {
    localStorage.setItem('gt-page-' + name, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** The lines of Workspace.tsx that are about these. Everything else that happens there is told by \`browser.does\`. */
export function Workspace({ browser }) {
  const [viewport, setViewport] = useState(browser.width);
  const [docs, setDocs] = useState(browser.documents);
  const [active, setActive] = useState(browser.active);
  const doc = docs.find((d) => d.id === active);
  const [error, setError] = useState('');
  const [widthSaved, setWidthSaved] = useState(() => preference('writing-width', null));
  const writingWidth = panelWidth('writing', viewport, widthSaved);
  function resizeWriting(value) {
    const next = value === null ? null : panelWidth('writing', viewport, value);
    setWidthSaved(next);
    remember('writing-width', next);
  }
  const [panel, setPanel] = useState(() => viewport >= 900 && preference('writing', true));
  const [settings, setSettings] = useState(() => loadSettings(preference('checks', null), preference('settings', null)));
  const [theme, setTheme] = useState('light');
  const [jump, setJump] = useState();
  const [generation, reset] = useState(0);
  const { custom, saved, safe, undoAvailable, restore } = useRevisions(documentVersion, setError);
  const rules = useRules(safe, settings, setError);
  const [showNotice, setShowNotice] = useState(true);
  const warning = error || (showNotice && saved && !custom && problems.oldEditor);
  const useCustomEditor = custom && doc?.githubAccess !== 'private';
  function update(change) {
    const next = { ...doc, ...(change.content && doc.githubTarget ? { githubDirty: true } : {}), ...change, updatedAt: 0 };
    setDocs((prev) => prev.map((d) => (d.id === doc.id ? next : d)));
  }
  function togglePanel(show) {
    setPanel(show);
    if (viewport >= 1080) remember('writing', show);
  }
  function changeSettings({ target, disabled }) {
    const next = { target, disabled };
    setSettings(next);
    if (!remember('checks', next)) setError(problems.rules);
  }
  const key = doc.id + ':' + generation;
  browser.shows(useCustomEditor ? key + custom.id : undefined);
  browser.now = { doc, settings: rules.settings, panel, writingWidth };
  browser.does = {
    rename: (title) => update({ title }),
    restore(title, content) {
      update({ title, content });
      reset((n) => n + 1);
    },
    theme() {
      const next = theme === 'light' ? 'dark' : 'light';
      setTheme(next);
      try {
        localStorage.setItem('gt-page-theme', next);
      } catch {
        setError(problems.theme);
      }
    },
    notes: () => togglePanel(!panel),
    resize(width) {
      setViewport(width);
      if (width >= 900 !== viewport >= 900) setPanel(width >= 900 && preference('writing', true));
    },
    jump: (index) => setJump({ index }),
    open(id) {
      setActive(id);
      setJump(undefined);
    },
  };
  return (
    <>
      <div className='their-menu'>
        {undoAvailable && <button type='button' onClick={() => restore('undo')}>{workspace.undoEditor}</button>}
        {saved && <button type='button' onClick={() => restore('reset')}>{workspace.restore}</button>}
      </div>
      {useCustomEditor && (
        <Frame
          key={key + custom.id}
          doc={doc}
          highlightCode={browser.highlightCode}
          onChange={update}
          panel={panel}
          onPanel={togglePanel}
          writingWidth={writingWidth}
          onWritingWidth={resizeWriting}
          settings={rules.settings}
          runRules={rules.run}
          onSettings={changeSettings}
          jump={jump}
          theme={theme}
          build={custom}
          onReady={() => {}}
          onError={setError}
        />
      )}
      {warning && (
        <div className='warning' role='alert'>
          {warning}{' '}
          {custom && (
            <button type='button' onClick={() => { restore('reset'); setError(''); }}>{workspace.restore}</button>
          )}
          <button type='button' onClick={() => (error ? setError('') : setShowNotice(false))}>{workspace.dismiss}</button>
        </div>
      )}
    </>
  );
}`,
  { folder: 'workspace' }
);

/** What the browser of this moment has. */
let browser;

/**
 * Gives texts for names, until there is no room. Whether the notes are open is kept even then: the original would forget
 * it with the next width of the window, while ours knows it until the page is closed.
 */
class Storage {
  #all = new Map();
  getItem = (name) => this.#all.get(name) ?? null;
  setItem(name, text) {
    if (this.isFull && name !== 'gt-page-writing')
      throw new DOMException('Full', 'QuotaExceededError');
    this.#all.set(name, text);
  }
  removeItem = (name) => void this.#all.delete(name);
  put = (name, text) =>
    text === undefined ? this.#all.delete(name) : this.#all.set(name, text);
}

/** One end of a line to a frame. What is said there arrives at once. */
class Port {
  onmessage = null;
  postMessage(message) {
    browser.told.push(shownMessage(structuredClone(message)));
  }
  close() {
    browser.told.push('close');
    browser.last = this;
    browser.line = undefined;
  }
}
/** Nobody went to a heading in a message without one. JSON has no word for that. */
const shownMessage = (message) =>
  Object.hasOwn(message, 'jump') && !message.jump
    ? { ...message, jump: 'nowhere' }
    : message;

/** The worker that runs rules. It is there for all browsers, one after the other. */
const engine = { open: undefined };
class Worker {
  constructor() {
    queueMicrotask(() => this.onmessage?.({ data: { ready: true } }));
  }
  postMessage({ source, text }) {
    const answer = (data) => {
      engine.open = undefined;
      this.onmessage({ data });
    };
    engine.open = { source, text, answer };
  }
  terminate() {
    engine.open = undefined;
  }
}

/** A database with these rows, or one that can't be opened. It waits until somebody lets it go on. */
function open() {
  const { rules } = browser.start;
  const request = {};
  browser.database = () => {
    if (!rules) return request.onerror();
    const change = { abort: () => void (change.isOver = true) };
    const asked = {};
    change.objectStore = () => ({
      getAll(_, most) {
        asked.result = structuredClone(rules.slice(0, most));
        queueMicrotask(() => {
          asked.onsuccess();
          if (!change.isOver) change.oncomplete();
        });
        return asked;
      },
    });
    request.result = { transaction: () => change, close() {} };
    request.onsuccess();
  };
  return request;
}

Object.assign(globalThis, {
  Worker,
  indexedDB: { open },
  MessageChannel: class {
    port1 = new Port();
    port2 = { other: this.port1 };
  },
});
const address = { search: '', origin: 'https://gt.page' };
globalThis.location = address;
globalThis.window.location = address;

/** Lets everything happen that is on its way. */
async function settle() {
  for (let i = 0; i < 4; i++) await new Promise(setImmediate);
}

/** A page whose frame is a stand-in too. */
export class Browser {
  told = [];
  /** What waits for an answer about the colors of code. */
  #colors = [];
  #keys = new Set();
  #texts = new Map();

  static async open(start) {
    browser = new Browser();
    browser.start = start;
    Object.assign(browser, {
      ...{
        width: start.width,
        documents: start.documents,
        active: start.active,
      },
    });
    globalThis.localStorage = browser.local = new Storage();
    globalThis.sessionStorage = browser.session = new Storage();
    browser.local.put('gt-page-checks', start.checks);
    browser.local.put('gt-page-settings', start.settings);
    browser.put(start.kept);
    browser.screen = new Screen(() => element(Workspace, { browser }), {
      elementFor: () => browser.frame,
      measures: () => true,
    });
    browser.screen.html();
    await settle();
    return browser;
  }
  put({ local, session }) {
    this.local.put('gt-page-build', local);
    this.session.put('gt-page-previous-build', session);
  }
  /** Ends it, so that nothing of it is left for the next one. */
  async close() {
    this.screen.close();
    while (engine.open) await this.#answer({ matches: [] });
  }

  /** The workspace shows the frame with this key, or none. */
  shows(key) {
    if (key === this.key) return;
    this.key = key;
    if (this.frame) this.frame.isConnected = false;
    this.frame = key && {
      isConnected: true,
      contentWindow: {
        postMessage: (message, _, [port]) => {
          this.told.push('connect');
          this.line = port.other;
          if (message !== 'gt.page:connect') throw new Error(message);
        },
      },
      ownerDocument: {
        addEventListener: (kind, run) =>
          kind === 'keydown' && this.#keys.add(run),
        removeEventListener: (_, run) => this.#keys.delete(run),
      },
      closest: () => null,
      focus: () => this.told.push('focus'),
    };
  }
  highlightCode = (blocks) =>
    new Promise((resolve, reject) => {
      this.#colors.push({ blocks, resolve, reject });
    });

  async take({ act, text, number, isOn, value, kept }) {
    const line = isOn ? this.last : this.line;
    switch (act) {
      case 'load': {
        const frame = this.screen.find(({ tag }) => tag === 'iframe');
        frame?.props.onLoad({ currentTarget: this.frame });
        break;
      }
      case 'say':
        if (line && value?.type === 'rules') this.#texts.set(value.value, line);
        line?.onmessage({ data: structuredClone(value) });
        break;
      case 'key':
        for (const press of this.#keys)
          press({
            key: 'a',
            metaKey: true,
            ctrlKey: false,
            preventDefault() {},
          });
        break;
      case 'rules':
        this.database?.();
        this.database = undefined;
        break;
      case 'rule':
        await this.#runRule(
          text ? { error: ruleErrors.limit } : { matches: spans(value) }
        );
        break;
      case 'colors': {
        const asked = this.#colors.shift();
        if (isOn) asked?.resolve(value.map(colors));
        else asked?.reject(new Error('No'));
        break;
      }
      case 'press': {
        const part = this.screen.find(({ props }) => props.className === text);
        const button = part?.children.find(
          ({ children, props }) => props?.onClick && children[0] === value
        );
        button?.props.onClick();
        break;
      }
      case 'restore':
        this.does.restore(text, value);
        break;
      case 'tab':
        this.put(kept);
        break;
      case 'room':
        this.local.isFull = isOn;
        break;
      default:
        this.does[act](text || number);
    }
    await settle();
    this.screen.html();
    await settle();
  }
  /** Answers about the rule that the frame of now waits for. Those of other frames go on for nobody. */
  async #runRule(answer) {
    while (engine.open) {
      const { source, text } = engine.open;
      if (this.line && this.#texts.get(text) === this.line) {
        this.told.push(`ran ${source}`);
        return this.#answer(answer);
      }
      await this.#answer({ matches: [] });
    }
  }
  async #answer(data) {
    engine.open.answer(data);
    await settle();
  }

  /** What there is to see, and what the frame was told since the last time. */
  look() {
    const { doc, settings, panel, writingWidth } = this.now;
    const { target, disabled, rules = [] } = settings;
    const buttons = (name) =>
      this.screen
        .find(({ props }) => props.className === name)
        ?.children.map(({ children }) => children[0]);
    const warning = this.screen.find(
      ({ props }) => props.className === 'warning'
    );
    const kept = (storage, name) => storage.getItem(`gt-page-${name}`);
    return {
      told: this.told.splice(0),
      is_framed: !!this.frame,
      menu: buttons('their-menu'),
      warning: warning ? [textOf(warning)] : [],
      title: doc.title,
      content: doc.content,
      is_pushed: !doc.githubDirty,
      checks: [
        target.hard,
        target.veryHard,
        disabled,
        rules.map(({ id }) => id),
      ],
      has_notes: panel,
      width: writingWidth,
      settings: ['checks', 'settings', 'writing', 'writing-width'].map((name) =>
        kept(this.local, name)
      ),
      kept: [kept(this.local, 'build'), kept(this.session, 'previous-build')],
    };
  }
}
const textOf = (node) =>
  typeof node === 'string' ? node : node.children.map(textOf).join('');
const spans = (value) => value.map(([start, end]) => ({ start, end }));
/** The first colors that highlighted code has. */
const COLORS = ['light-dark(#24292E,#E1E4E8)', 'light-dark(#586069,#D1D5DA)'];
const colors = (block) =>
  block.map(([from, to, color]) => ({ from, to, color: COLORS[color - 1] }));

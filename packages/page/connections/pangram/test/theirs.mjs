// The original as somebody has it on their computer. Its main process, its connection, its checks and its screens are as they
// are. Only the editor shows nothing.
import {
  issuer,
  resource,
} from '../../../../../apps/desktop/src/pangramAuth.ts';
import { appOrigin } from '../../../../../apps/page/src/library/platform.ts';
import { state } from '../../../../doc/test/original.mjs';
import { marksOf } from '../../../../grading/test/marks.mjs';
import { SlowWorker } from '../../../../grading/test/plugin.mjs';
import { TheirMain } from '../../../../pangram/test/theirs.mjs';
import { plain } from '../../../test/html.mjs';
import { AS_APP, original } from '../../../test/original.mjs';
import { Screen, element } from '../../../test/react.mjs';

const page = await original(
  `
import { useEffect, useSyncExternalStore } from 'react';
import { Writing } from '../editor/Writing';
import { WritingNotes } from '../editor/WritingNotes';
import { createGradingPlugin, pendingPassages, updateExternalCheck } from '../grading';
import { pangram as texts } from '../library/messages.en-US';
import { ConnectionSetups } from './ConnectionSetup';
import { PangramConnection } from './PangramConnection';
import { usePangram } from './usePangram';
export { defaultSettings } from '../library/settings';
export { createGradingPlugin };

/** What the workspace and the page of a document show about Pangram. */
export function Workspace({ paper }) {
  const { key, isCustom, canCopy, view, graded } = useSyncExternalStore(paper.listen, paper.read);
  const unavailable = isCustom ? texts.custom : canCopy ? '' : texts.restricted;
  const { controls, check, progress } = usePangram(false, key, unavailable);
  const own = unavailable ? undefined : check;
  useEffect(() => { if (view) updateExternalCheck(view, own); }, [view, own]);
  paper.isOn = controls.enabled;
  return <>
    <PangramConnection account={controls} />
    {graded && <Notes view={view} {...graded} check={own} progress={progress} />}
    <ConnectionSetups pangram={controls} />
  </>;
}
/** The grade in the bar, and its popup with all that was found. */
export function Grade({ paper, settings }) {
  const { key, view, graded } = useSyncExternalStore(paper.listen, paper.read);
  return view ? <Writing key={key} report={graded?.report} settings={settings} onSettings={() => {}} select={() => {}} /> : null;
}
function Notes({ view, report, doc, check, progress }) {
  const now = view.state.doc;
  const passages = pendingPassages(view.state);
  const checking = check && progress && passages && now.textContent.trim() ? { rule: check.rule, label: progress, passages } : undefined;
  if (!report.issues.length && !checking) return null;
  return <WritingNotes report={report} stale={doc !== now} checking={checking} select={() => {}} view={view} paper={{ current: null }} />;
}`,
  { folder: 'workspace', define: AS_APP }
);

/** Grades a text at once. */
globalThis.Worker = class extends SlowWorker {
  postMessage(job) {
    super.postMessage(job);
    queueMicrotask(() => this.answer());
  }
  terminate() {
    this.onmessage = () => {};
  }
};
const SETTINGS = page.defaultSettings;
/** Where the original gets its tokens. */
const tokens = `${issuer}/oauth2/token`;

/** The view of a document, as far as its plugins see it. `tell` hears when something has changed. */
class View {
  isDestroyed = false;
  constructor(doc, tell) {
    this.tell = tell;
    this.plugin = page.createGradingPlugin(SETTINGS, (report, doc) => {
      this.graded = { report, doc };
      tell();
    });
    this.state = state.EditorState.create({ doc, plugins: [this.plugin] });
    this.mounted = this.plugin.spec.view(this);
  }
  dispatch(tr) {
    const before = this.state;
    this.state = before.apply(tr);
    this.mounted.update(this, before);
    this.tell();
  }
  focus() {}
  destroy() {
    this.isDestroyed = true;
    this.mounted.destroy();
  }
}

/** The document on the screen. */
class Paper {
  #listeners = new Set();
  #now = { key: 'undefined:0', canCopy: true };
  read = () => this.#now;
  listen = (notify) => {
    this.#listeners.add(notify);
    return () => this.#listeners.delete(notify);
  };
  /** Shows a document. GT Page doesn't read one that is in a custom editor. */
  open({ key, doc, canCopy }, isCustom) {
    let { view } = this.#now;
    if (isCustom || key !== this.#now.key) {
      view?.destroy();
      view = undefined;
    }
    if (!isCustom)
      view ??= new View(doc, () => this.#change({ graded: view.graded }));
    this.#change({ key, canCopy, isCustom, view, graded: view?.graded });
  }
  close() {
    this.#now.view?.destroy();
  }
  #change(changes) {
    this.#now = { ...this.#now, ...changes };
    for (const notify of this.#listeners) notify();
  }
}

export class TheirComputer extends TheirMain {
  /** Whether the browser is back from a sign-in and GT Page is at it. */
  isSigningIn = false;
  /** Whether that is over, and the page hasn't asked about it since. */
  #isUnaware = false;
  /** What the page asks of the main process right now, with the name of each. */
  #asks = new Map();
  start(build) {
    super.start(build);
    this.#load();
  }
  reload() {
    super.reload();
    this.#load();
  }
  #load() {
    this.isSigningIn = this.#isUnaware = false;
    this.#asks = new Map();
    this.screen?.close();
    this.grade?.close();
    this.paper?.close();
    const paper = (this.paper = new Paper());
    this.screen = new Screen(() => element(page.Workspace, { paper }));
    this.grade = new Screen(() =>
      element(page.Grade, { paper, settings: SETTINGS })
    );
    this.screen.html();
  }
  /**
   * Whether its window can be loaded again without losing what it does with the account. The next check would have to wait for
   * tokens that are still on their way, and ours only looks every 50 ms whether they are there.
   */
  get canReload() {
    const isChecking = this.asked.at(-1)?.url === resource;
    const isRenewing = [...this.waiting].some(({ url }) => url === tokens);
    return !this.isSigningIn && !isRenewing && (!this.#asks.size || isChecking);
  }
  /**
   * Whether the page doesn't know yet what the main process does: that a sign-in is over, or that it checks nothing any more,
   * because a new token came after an edit or another document had stopped the check, and couldn't be saved. It hears of that
   * with the answer to the next check.
   */
  get isBehind() {
    const isChecking = [...this.#asks.values()].every((it) => it === 'scan');
    const hasStopped = this.paper.isOn && isChecking && !this.kept().build;
    return this.#isUnaware || hasStopped;
  }
  /** What the page asks its main process. */
  async ask({ headers, body, signal }) {
    const request = { method: 'POST', headers, body };
    const answer = this.main.handle(
      new Request(`${appOrigin}/pangram`, request)
    );
    const stopped = new Promise((_, fail) =>
      signal?.addEventListener('abort', () => fail(signal.reason))
    );
    const asks = this.#asks;
    const { action } = JSON.parse(body);
    asks.set(answer, action);
    try {
      const response = await Promise.race([answer, stopped]);
      if (action === 'status') this.#isUnaware = false;
      return response;
    } finally {
      asks.delete(answer);
    }
  }
  async visit({ query, isAnswer }) {
    this.isSigningIn = isAnswer;
    const headers = { host: '127.0.0.1:9465' };
    await super.visit({ method: 'GET', query: `?${query}`, headers });
    if (!isAnswer) return;
    this.isSigningIn = false;
    this.#isUnaware = true;
  }
  press = (name) =>
    name === 'Escape' ? this.screen.dismiss() : this.screen.press(name);
  /** What opens the list of Pangram's passages in the popup of the grade, if there are any. */
  get list() {
    const names = this.grade.controls();
    return names.find((name) => name.startsWith('Likely AI-generated'));
  }
  expand = () => this.grade.press(this.list);
  open = (document, isCustom) => this.paper.open(document, isCustom);
  edit = (tr) => this.paper.read().view.dispatch(tr);

  /** It cuts a long quote anywhere, even in the middle of a character. Ours never does. */
  html = () =>
    plain(this.screen.html() + this.grade.html()).replace(
      /[\ud800-\udbff](?=”)/g,
      ''
    );
  /** What is marked in the document. */
  marks() {
    const { view } = this.paper.read();
    if (!view) return [];
    const own = view.plugin.getState(view.state);
    return marksOf(own, own.issues);
  }
}

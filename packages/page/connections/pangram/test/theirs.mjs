// The original as somebody has it on their computer. Its main process, its connection, the plugin that reads the document
// and its screens are as they are. Only the editor shows nothing.
import { appOrigin } from '../../../../../apps/page/src/library/platform.ts';
import { state } from '../../../../doc/test/original.mjs';
import { TheirMain } from '../../../../pangram/test/theirs.mjs';
import { plain } from '../../../test/html.mjs';
import { AS_APP, original } from '../../../test/original.mjs';
import { Screen, element } from '../../../test/react.mjs';

export const page = await original(
  `
import { useEffect, useSyncExternalStore } from 'react';
import { createGradingPlugin, pendingPassages, updateExternalCheck } from '../grading';
import { project } from '../grading/document';
import { externalFindings } from '../grading/projection';
import { pangram as texts } from '../library/messages.en-US';
import { ConnectionSetups } from './ConnectionSetup';
import { PangramConnection } from './PangramConnection';
import { pangramRule as rule, usePangram } from './usePangram';
export { createGradingPlugin, externalFindings, pendingPassages, project, rule };

/** What the workspace and the page of a document do about Pangram. */
export function Workspace({ paper }) {
  const { key, barrier, view } = useSyncExternalStore(paper.listen, paper.read);
  const { controls, check, progress } = usePangram(false, key, barrier ? texts[barrier] : '');
  const own = barrier === 'restricted' ? undefined : check;
  useEffect(() => { if (view) updateExternalCheck(view, own); }, [view, own]);
  paper.progress = own && progress;
  paper.isOn = controls.enabled;
  return <><PangramConnection account={controls} /><ConnectionSetups pangram={controls} /></>;
}`,
  { folder: 'workspace', define: AS_APP }
);

/** Grades a text at once and finds nothing in it. */
globalThis.Worker = class {
  postMessage({ id }) {
    const result = { score: 100, counts: {}, issues: [] };
    queueMicrotask(() => this.onmessage({ data: { id, result } }));
  }
  terminate() {
    this.onmessage = () => {};
  }
};
const SETTINGS = { target: { hard: 10, veryHard: 14 }, disabled: [] };

/** The view of a document, as far as its plugins see it. */
class View {
  isDestroyed = false;
  constructor(doc) {
    const plugin = page.createGradingPlugin(SETTINGS, (report, doc) => {
      this.graded = { report, doc };
    });
    this.state = state.EditorState.create({ doc, plugins: [plugin] });
    this.plugin = plugin.spec.view(this);
  }
  dispatch(tr) {
    const before = this.state;
    this.state = before.apply(tr);
    this.plugin.update(this, before);
  }
  destroy() {
    this.isDestroyed = true;
    this.plugin.destroy();
  }
}

/** The document on the screen. */
class Paper {
  #listeners = new Set();
  #now = { key: 'undefined:0' };
  read = () => this.#now;
  listen = (notify) => {
    this.#listeners.add(notify);
    return () => this.#listeners.delete(notify);
  };
  open({ key, doc, barrier }) {
    let { view } = this.#now;
    if (isOtherView({ key, barrier }, this.#now)) {
      view?.destroy();
      view = barrier === 'custom' ? undefined : new View(doc);
    }
    this.#now = { key, barrier, view };
    for (const notify of this.#listeners) notify();
  }
}
/** Where a card about a passage belongs. */
export const place = ({ from, to }) => ({ from, to });
/** Whether the document isn't shown where the last one was. An editor of somebody's own takes the place of the page. */
export const isOtherView = (now, last) =>
  now.key !== last.key ||
  (now.barrier === 'custom') !== (last.barrier === 'custom');

export class TheirComputer extends TheirMain {
  /** Whether the browser is back from a sign-in and GT Page is at it. */
  isSigningIn = false;
  /** Whether that is over, and the page hasn't asked about it since. */
  isBehind = false;
  start(build) {
    super.start(build);
    this.isSigningIn = this.isBehind = false;
    this.screen?.close();
    const paper = (this.paper = new Paper());
    this.screen = new Screen(() => element(page.Workspace, { paper }));
    this.screen.html();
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
    const response = await Promise.race([answer, stopped]);
    if (JSON.parse(body).action === 'status') this.isBehind = false;
    return response;
  }
  async visit({ query, isAnswer }) {
    this.isSigningIn = isAnswer;
    const headers = { host: '127.0.0.1:9465' };
    await super.visit({ method: 'GET', query: `?${query}`, headers });
    if (!isAnswer) return;
    this.isSigningIn = false;
    this.isBehind = true;
  }
  press = (name) =>
    name === 'Escape' ? this.screen.dismiss() : this.screen.press(name);
  open = (document) => this.paper.open(document);
  edit = (tr) => this.paper.read().view.dispatch(tr);

  html = () => plain(this.screen.html());
  /** What the editor shows of the check, once the newest text was read. */
  marks() {
    const { view } = this.paper.read();
    if (!view || view.graded?.doc !== view.state.doc) return;
    const waiting = page.pendingPassages(view.state);
    const isChecking = !!(
      this.paper.progress &&
      waiting &&
      view.state.doc.textContent.trim()
    );
    return {
      // A note says the advice of the rule when a passage has none of its own.
      passages: view.graded.report.issues
        .filter(({ type }) => type === page.rule.id)
        .map((issue) => ({ advice: page.rule.description, ...issue })),
      waiting: isChecking ? waiting.map(place) : [],
      isChecking,
    };
  }
}

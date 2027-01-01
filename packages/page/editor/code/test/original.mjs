// The original's colors of code, in an editor without a page, where a test makes up the time and the colors.
import { codeHighlight } from '../../../../../apps/page/src/editor/codeHighlight.ts';
import {
  history,
  schema,
  state,
  transform,
} from '../../../../doc/test/original.mjs';

/** Time that only passes when a test says so. */
class Clock {
  now = 1000;
  count = 0;
  timers = new Map();
  start(ring, ms) {
    this.timers.set(++this.count, { at: this.now + ms, ring });
    return this.count;
  }
  /** The time of the next timer. */
  next() {
    return Math.min(...Array.from(this.timers.values(), ({ at }) => at));
  }
  pass(ms) {
    const end = this.now + ms;
    for (let at; (at = this.next()) <= end; ) {
      const [timer, { ring }] = [...this.timers].find(
        ([, one]) => one.at === at
      );
      this.timers.delete(timer);
      this.now = at;
      ring();
    }
    this.now = end;
  }
}
/** The time of the editor that was made last. */
let clock;
globalThis.setTimeout = (ring, ms) => clock.start(ring, ms);
globalThis.clearTimeout = (timer) => void clock.timers.delete(timer);
const { now } = Date;
Date.now = () => clock?.now ?? now();
/** Lets everything happen that only waits for a promise. */
const settled = () => new Promise((done) => setImmediate(done));

/** An editor with some documents, of which one is open. They are JSON, and so is what it `does`. */
export class Original {
  /** The work that it has asked for, and that which wasn't told of yet. */
  jobs = [];
  asked = [];
  constructor(documents) {
    clock = new Clock();
    this.documents = [...documents];
    this.open(0);
  }
  open(id) {
    if (this.view) {
      this.part.destroy();
      this.documents[this.id] = this.doc.toJSON();
    }
    this.id = id;
    this.plugin = codeHighlight(
      (blocks) =>
        new Promise((resolve, reject) => {
          this.jobs.push({ blocks, resolve, reject });
          this.asked.push(blocks.map(({ lang, text }) => [lang, text]));
        })
    );
    const doc = schema.nodeFromJSON(this.documents[id]);
    const plugins = [history.history(), this.plugin];
    this.view = {
      state: state.EditorState.create({ doc, plugins }),
      dispatch: (tr) => {
        const before = this.view.state;
        this.view.state = before.apply(tr);
        this.part.update(this.view, before);
      },
    };
    this.part = this.plugin.spec.view(this.view);
  }
  get doc() {
    return this.view.state.doc;
  }
  edit(steps, isPaste) {
    const { tr } = this.view.state;
    for (const step of steps) tr.step(transform.Step.fromJSON(schema, step));
    if (isPaste) tr.setMeta('paste', true).setMeta('uiEvent', 'paste');
    this.view.dispatch(tr);
  }
  answer(job, colors) {
    const { resolve, reject } = this.jobs[job];
    this.jobs[job] = undefined;
    if (colors)
      resolve(
        colors.map((list) =>
          list.map((token) => ({ ...token, color: `${token.color}` }))
        )
      );
    else reject(new Error('The worker is gone'));
  }
  async does({ act, steps, isPaste, ms, id, job, colors }) {
    const { view } = this;
    if (act === 'edit') this.edit(steps, isPaste);
    if (act === 'undo' || act === 'redo')
      history[act](view.state, view.dispatch);
    if (act === 'pass') clock.pass(ms);
    if (act === 'open') this.open(Number(id));
    if (act === 'answer') this.answer(job, colors);
    await settled();
  }
  /** What can be seen now. */
  seen() {
    const at = clock.next();
    const { decorations } = this.plugin.getState(this.view.state);
    return {
      asked: this.asked.splice(0),
      rings: at === Infinity ? null : at - clock.now,
      marks: decorations
        .find()
        .map(({ from, to, type }) => [
          from,
          to,
          Number(type.attrs.style.slice('--token:'.length)),
        ]),
    };
  }
}

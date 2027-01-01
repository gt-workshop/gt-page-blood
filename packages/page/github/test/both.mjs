// One dialog of GitHub in both versions. Somebody does the same in both, and after each step both have to show the same.
import { after } from 'node:test';
import { Screen, element } from '../../test/react.mjs';
import { compare, inBlood, inOurs, ours, settle, space } from './states.mjs';

// What the dialogs are about. Names and texts have signs in them that mean something in HTML.
export const MAIN = { ...space, branch: 'writer/gt-page/abc123' };
const PULL = { repo: space.repo, number: 12345, title: 'Add a <guide>' };
const fork = { repo: 'contributor/fork', branch: 'docs/<intro>' };
export const FORK = { ...space, ...fork, pull: PULL };

/** What ours hears when the job with this number is done. */
export const done = (turn, what) => ({
  $: 'Github',
  _0: { $: 'Done', turn, done: what },
});
/** The same for a failure, by the original's code for it. */
export const failed = (code) => ({
  $: 'Failed',
  _0: code[0].toUpperCase() + code.slice(1),
});

let steps = 0;
after(() => console.log(`${steps} steps are the same`));

export class Both {
  #about;
  /** `draw` gives the original's `component` its `props`. */
  constructor(about, state, component, props) {
    this.#about = JSON.stringify(about);
    this.state = state;
    this.screen = new Screen(() => element(component, props));
    this.same('at first');
  }
  /** What ours knows about the dialog. */
  get form() {
    return this.state.github.dialog._0;
  }
  same(what) {
    steps++;
    compare(this.state, this.screen, `${this.#about}: ${what}`);
  }
  write(name, text) {
    this.screen.write(name, text);
    ours.tell(this.state, ours.write(this.state, name, text));
    this.same(`“${text}” in ${name}`);
  }
  /**
   * Presses the first control that has this in its name. With `what`, the original knows at once what comes of it, and ours
   * has a job that ends like this.
   */
  async press(part, what) {
    const name = this.screen.controls().find((one) => one.includes(part));
    const msg = ours.press(this.state, name);
    this.screen.press(name);
    await settle();
    ours.tell(this.state, msg);
    if (what) ours.tell(this.state, done(this.form.waits, what));
    this.same(`after “${name}”`);
  }
  /** Gives the command, which is the last thing that can be pressed. */
  give = (what) => this.press(this.screen.controls().at(-1), what);
  /** Lets the job of ours end like this. The original has its answer already. */
  async hear(what) {
    await settle();
    ours.tell(this.state, done(this.form.waits, what));
    this.same(`after ${JSON.stringify(what).slice(0, 80)}`);
  }
}

/** Ours with this dialog, for somebody who has signed in. */
export const withDialog = ($, form, workspace) =>
  inOurs({
    login: space.login,
    workspace: workspace && inBlood(workspace),
    dialog: { $, _0: form },
  });

/** Takes the requests of the original. Each waits until `answer` or `fail` says what comes back. */
export function network(t) {
  const asked = [];
  t.mock.method(
    globalThis,
    'fetch',
    () => new Promise((answer) => asked.push(answer))
  );
  const reply = (ok, data) =>
    asked.shift()({ ok, json: () => Promise.resolve(data) });
  return {
    answer: (data) => reply(true, data),
    fail: (code) => reply(false, { error: code }),
  };
}

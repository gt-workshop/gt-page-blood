// GitHub's button and its dialogs in both versions, each in any state that a test wants to see.
import assert from 'node:assert/strict';
import { build } from '../../../../tools/bloodjs/test/build.mjs';
import { assertSame, plain } from '../../test/html.mjs';
import { AS_APP, original } from '../../test/original.mjs';
import { PERSON } from '../../test/ours.mjs';

/** The original's components. */
export const theirs = await original(
  `export { UserError } from '../editor/locale';
export { Connections } from './Connections';
export { CommitForm } from './GitHubCommit';
export { GitHubRefresh, NewGitHubFile } from './GitHubFiles';
export { GitHubConnect } from './GitHubOpen';
export { GitHubPull } from './GitHubPull';
export { GitHubPush } from './GitHubPush';
export { GitHubAccountSettings, GitHubSettings } from './GitHubSettings';
export { GitHubLookup, GitHubResume } from './GitHubTarget';`,
  { folder: 'workspace', define: AS_APP }
);

const { fast } = await build(
  `
pub fn start() -> page.State {
    provide { host.Settings.Brief, chatgpt.Memory.Brief, pangram.Memory.Brief } {
        let s = page.start(1440.0, false)
        page.connections.add(mut s, "active:x")
        s
    }
}
/// Tells the page something. Nobody does what it asks for then.
pub fn tell(mut s: page.State, move msg: page.Msg) {
    let c = view.Commands<page.Msg, page.Job>.none()
    page.on(mut s, move msg, mut c)
}
pub fn lines(before: str, after: str) -> Vec<github.DiffLine> { provide { std.sys.Clock.Fixed } { github.changed_lines(before, after) } }
/// What people read about a failure.
pub fn text_of(why: github.Failure) -> str { why.text() }

/// The button, or what has opened.
fn shown(mut v: view.View<page.Msg>, s: page.State) {
    let .Some(own) = s.github else { return }
    if own.sign_in() is .None && own.dialog() is .None { page.github.button(mut v, own, s.files.is_ready) }
    page.github.sign_in(mut v, s)
    page.github.dialogs(mut v, s)
}
${PERSON}`,
  ['chatgpt', 'github', 'host', 'page', 'pangram', 'view'],
  { onlyFast: true }
);
export const ours = fast;

/** Ours, with these parts of what the package knows. */
export function inOurs(github, { isReady = true } = {}) {
  const state = ours.start();
  state.files.isReady = isReady;
  Object.assign(state.github, github);
  return state;
}
/** Compares what both show and what can be pressed, and gives what each press says. */
export function compare(state, screen, about) {
  assertSame(plain(ours.html(state)), plain(screen.html()), about);
  const names = ours.controls(state);
  assert.deepEqual(names, screen.controls(), about);
  return names.map((name) => [name, ours.press(state, name)?._0]);
}

/** Every way to choose one of each. */
export const all = (choices) =>
  Object.entries(choices).reduce(
    (made, [name, values]) =>
      made.flatMap((one) => values.map((value) => ({ ...one, [name]: value }))),
    [{}]
  );
export const YES_NO = [true, false];

export const source = { name: 'writer/notes', branch: 'main', private: true };
/** A workspace as the original has it. */
export const space = {
  login: 'writer',
  source,
  repo: source.name,
  branch: 'main',
  interval: 0,
};
/** The same workspace in ours. */
export const inBlood = ({ project, ...w }) => ({ ...w, isProject: !!project });

/** Lets everything happen that doesn't wait for anybody. */
export const settle = () => new Promise((done) => setImmediate(done));

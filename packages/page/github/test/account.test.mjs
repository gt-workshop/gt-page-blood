// The button in the library, signing in and the dialog of the account, in every state that they can be in. The original
// and ours show the same, and what can be pressed is the same and does the same.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from '../../../../tools/bloodjs/test/build.mjs';
import { plain } from '../../test/html.mjs';
import { AS_APP, original } from '../../test/original.mjs';
import { PERSON } from '../../test/ours.mjs';
import { Screen, element } from '../../test/react.mjs';

const theirs = await original(
  `export { Connections } from './Connections';
export { GitHubConnect } from './GitHubOpen';
export { GitHubAccountSettings } from './GitHubSettings';`,
  { folder: 'workspace', define: AS_APP }
);
const { fast: ours } = await build(
  `
pub fn start() -> page.State {
    provide { host.Settings.Brief, pangram.Memory.Brief } {
        let s = page.start(1440.0, false)
        page.connections.add(mut s, "active:x")
        s
    }
}
/// The button, or what has opened.
fn shown(mut v: view.View<page.Msg>, s: page.State) {
    let .Some(own) = s.github else { return }
    if own.sign_in() is .None && own.dialog() is .None { page.github.button(mut v, own, s.files.is_ready) }
    page.github.sign_in(mut v, s)
    page.github.dialogs(mut v, s)
}
${PERSON}`,
  ['github', 'host', 'page', 'pangram', 'view'],
  { onlyFast: true }
);

/** Every way to choose one of each. */
const all = (choices) =>
  Object.entries(choices).reduce(
    (made, [name, values]) =>
      made.flatMap((one) => values.map((value) => ({ ...one, [name]: value }))),
    [{}]
  );
const YES_NO = [true, false];

/** Ours, with these parts of what the package knows. */
function inOurs(github, { isReady = true } = {}) {
  const state = ours.start();
  state.files.isReady = isReady;
  Object.assign(state.github, github);
  return state;
}
/** Compares what both show and what can be pressed, and gives what each press says. */
function compare(state, screen, about) {
  assert.equal(plain(ours.html(state)), plain(screen.html()), about);
  const names = ours.controls(state);
  assert.deepEqual(names, screen.controls(), about);
  return names.map((name) => [name, ours.press(state, name)?._0]);
}

const source = { name: 'writer/notes', branch: 'main', private: true };
const space = {
  login: 'writer',
  source,
  repo: source.name,
  branch: 'main',
  isProject: false,
  interval: 0,
};
/** The element of a component that only its parent can make. */
const part = (parent, name) => {
  const found = [parent.props.children].flat(9).flatMap((child) => {
    if (!child?.props) return [];
    return child.type?.name === name ? child : (part(child, name) ?? []);
  });
  return found[0];
};

test('the button says whose account it is and how pushing goes', (t) => {
  const last = new Date(2026, 4, 9, 15, 4);
  const time = last.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });
  const states = all({
    isReady: YES_NO,
    login: [undefined, 'writer'],
    workspace: [undefined, space],
    pushing: YES_NO,
    pending: YES_NO,
    error: ['', 'No <answer>'],
    last: [undefined, last],
  }).filter((s) =>
    s.isReady ? s.login || !(s.workspace || s.pushing) : !s.login
  );
  for (const { isReady, login, ...sync } of states) {
    const about = JSON.stringify({ isReady, login, ...sync });
    const said = [];
    const github = isReady
      ? { login, sync, go: (action) => said.push(action) }
      : undefined;
    const screen = new Screen(() =>
      part(theirs.Connections({ github, safe: true }), 'GitHubConnection')
    );
    const state = inOurs(
      {
        login,
        workspace: sync.workspace,
        drafts: [{ path: 'a.md', id: 'a', isDirty: sync.pending }],
        sync: {
          waits: sync.pushing ? 1 : undefined,
          error: sync.error,
          last: sync.last ? time : '',
        },
      },
      { isReady }
    );
    for (const [name, msg] of compare(state, screen, about)) {
      screen.press(name);
      assert.deepEqual(msg, { $: 'Go', _0: login ? 'Account' : 'Open' }, about);
      assert.deepEqual(said, [login ? 'account' : 'open'], about);
    }
  }
  t.diagnostic(`${states.length} states`);
});

/** Lets everything happen that doesn't wait for anybody. */
const settle = () => new Promise((done) => setImmediate(done));

test('the code stays in sight until someone has entered it', async (t) => {
  const answers = [];
  const copies = [];
  const asked = [];
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(globalThis, 'fetch', (url, { body, signal }) => {
    asked.push(JSON.parse(body).action);
    return new Promise((done, fail) => {
      signal?.addEventListener('abort', () => fail(signal.reason));
      answers.push((data, ok = true) =>
        done({ ok, json: () => Promise.resolve(data) })
      );
    });
  });
  t.mock.getter(globalThis, 'navigator', () => ({
    clipboard: {
      writeText: (text) =>
        new Promise((done, fail) => copies.push({ text, done, fail })),
    },
  }));
  const said = [];
  const screen = new Screen(() =>
    element(theirs.GitHubConnect, {
      close: () => said.push('close'),
      connected: (login) => said.push(login),
    })
  );
  const own = { code: '', pauseMs: 5000, error: '' };
  const same = (signIn, about) =>
    compare(inOurs({ signIn: { ...own, ...signIn } }), screen, about);
  const answer = async (...given) => {
    answers.shift()(...given);
    await settle();
  };

  assert.deepEqual(same({ waits: 1 }, 'before the code'), [
    ['Cancel', { $: 'SignIn', _0: 'Cancel' }],
  ]);
  await answer({ code: 'ABCD-EFGH', interval: 5 });
  const code = { code: 'ABCD-EFGH' };
  assert.deepEqual(
    same(code, 'with a code').map(([, msg]) => msg._0),
    ['Copy', 'Cancel']
  );
  for (const isCopied of [false, true, false]) {
    screen.press(screen.controls()[0]);
    const { text, done, fail } = copies.pop();
    assert.equal(text, code.code);
    (isCopied ? done : fail)();
    await settle();
    same({ ...code, isCopied }, `copied: ${isCopied}`);
  }
  // Nobody has entered it yet, and then GitHub doesn't answer.
  t.mock.timers.tick(5000);
  await answer({});
  same({ ...code, isCopied: false }, 'after the first question');
  t.mock.timers.tick(5000);
  await answer({ error: 'expired' }, false);
  const error = 'Your GitHub sign-in code expired. Try again for a new code.';
  const names = same({ error }, 'after an error');
  assert.deepEqual(names, [
    ['Try again', { $: 'SignIn', _0: 'Retry' }],
    ['Cancel', { $: 'SignIn', _0: 'Cancel' }],
  ]);
  screen.press('Try again');
  await settle();
  same({ waits: 2 }, 'the second time');
  await answer({ code: 'WXYZ-1234', interval: 5 });
  same({ code: 'WXYZ-1234' }, 'with another code');
  t.mock.timers.tick(5000);
  await answer({ login: 'writer' });
  screen.press('Cancel');
  assert.deepEqual(said, ['writer', 'close']);
  assert.deepEqual(asked, [
    'start',
    'poll',
    'poll',
    'start',
    'poll',
    'disconnect',
  ]);
  screen.close();
});

test('the account has a row for everything that it can do', (t) => {
  const pull = { repo: source.name, number: 1042, title: 'A guide' };
  const states = [
    undefined,
    ...all({
      branch: ['main', 'writer/gt-page/abc123', 'writer/<gt>/abc', 'other/x'],
      pull: [undefined, pull],
      project: [undefined, true],
      interval: [0, 1, 5, 15],
    }).filter((w) => !(w.pull && (w.project || w.interval))),
  ];
  for (const w of states) {
    const about = JSON.stringify(w ?? 'no repository');
    const said = [];
    const says =
      (name) =>
      (...given) =>
        // A button that is pressed also gives its event, which nobody reads.
        said.push(
          [name, ...given.filter((x) => typeof x === 'string')].join(' ')
        );
    const current = w && { ...space, ...w };
    const screen = new Screen(() =>
      element(theirs.GitHubAccountSettings, {
        login: 'writer',
        current,
        go: says('go'),
        open: says('open'),
        disconnect: says('disconnect'),
        close: says('close'),
      })
    );
    const state = inOurs({
      login: 'writer',
      workspace: w && { ...current, isProject: !!w.project },
      dialog: 'Account',
    });
    for (const [name, msg] of compare(state, screen, about)) {
      screen.press(name);
      const means = {
        Dialog: 'open',
        Disconnect: 'disconnect',
        Close: 'close',
        Go: `go ${msg._0?.toLowerCase?.()}`,
      };
      assert.equal(said.pop(), means[msg.$ ?? msg], `${name} in ${about}`);
    }
    assert.equal(ours.dismiss(state)._0, 'Close');
    screen.dismiss();
    assert.deepEqual(said, ['close']);
  }
  t.diagnostic(`${states.length} states`);
});

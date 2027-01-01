// The button in the library, signing in and the dialog of the account, in every state that they can be in. The original
// and ours show the same, and what can be pressed is the same and does the same.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Screen, element } from '../../test/react.mjs';
import {
  YES_NO,
  all,
  compare,
  inBlood,
  inOurs,
  ours,
  settle,
  source,
  space,
  theirs,
} from './states.mjs';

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
    workspace: [undefined, inBlood(space)],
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
      workspace: w && inBlood(current),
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

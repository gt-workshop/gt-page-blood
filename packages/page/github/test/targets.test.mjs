// The dialogs about files and where their edits go, about everything that they can be about and through all that can
// happen in them, as in reviews.test.mjs.
import { test } from 'node:test';
import { Both, FORK, MAIN, failed, network, withDialog } from './both.mjs';
import {
  YES_NO,
  all,
  inBlood,
  inOurs,
  ours,
  space,
  theirs,
} from './states.mjs';

test('a new file is refused until it has a path of its own', async (t) => {
  const { answer, fail } = network(t);
  const states = all({
    isCopy: YES_NO,
    interval: [0, 1, 5, 15],
    branch: [MAIN.branch, 'docs/<edit>'],
  });
  for (const { isCopy, interval, branch } of states) {
    const workspace = { ...MAIN, interval, branch };
    const form = {
      workspace: inBlood(workspace),
      original: isCopy ? 'a' : undefined,
      path: '',
    };
    const copy = isCopy ? { title: '' } : undefined;
    const both = new Both(
      { isCopy, interval, branch },
      withDialog('NewFile', form, workspace),
      theirs.NewGitHubFile,
      { workspace, docs: [], copy, add() {}, close() {} }
    );
    const field = 'File path';
    both.write(field, '  ');
    both.write(field, '../<a>.md');
    await both.give();
    both.write(field, 'notes/b.md');
    await both.give();
    answer({ text: '', sha: 'a'.repeat(40) });
    await both.hear(failed('duplicate'));
    both.write(field, 'notes/c.mdx');
    await both.give();
    fail('unavailable');
    await both.hear(failed('unavailable'));
  }
});

test('a refreshed draft says what becomes of its edits', async (t) => {
  const { fail } = network(t);
  for (const workspace of [MAIN, { ...MAIN, base: 'ma<in>' }]) {
    const path = 'book/<intro>.md';
    const form = {
      id: 'a',
      workspace: inBlood(workspace),
      path,
      seen: 0,
      error: '',
    };
    const props = { workspace, path, async replace() {}, close() {} };
    const both = new Both(
      workspace,
      withDialog('Refresh', form),
      theirs.GitHubRefresh,
      props
    );
    // The draft isn't in the library here, so ours has nothing to read.
    both.screen.press(both.screen.controls().at(-1));
    both.form.waits = 1;
    both.same('while it reads the file');
    fail('missing');
    await both.hear(failed('missing'));
  }
});

test('an address leads to a repository or a pull request', async (t) => {
  const { fail } = network(t);
  const state = withDialog('Lookup', { isImport: false, text: '' });
  const props = { login: 'writer', choose() {}, save() {}, close() {} };
  const both = new Both('an address', state, theirs.GitHubLookup, props);
  const field = 'Repository or pull request';
  both.write(field, ' ');
  both.write(field, 'no <address>');
  await both.give(failed('badRepo'));
  for (const code of ['missing', 'denied', 'limit']) {
    both.write(field, space.repo);
    await both.give();
    fail(code);
    await both.hear(failed(code));
  }
});

test('a draft can go back to where its edits went before', async (t) => {
  const { fail } = network(t);
  for (const space of [MAIN, FORK]) {
    const target = { ...space, path: 'book/<intro>.md' };
    const state = withDialog('Resume', { target, error: '' });
    const props = { login: 'writer', target, save() {}, close() {} };
    const both = new Both(target, state, theirs.GitHubResume, props);
    await both.give();
    fail('missing');
    await both.hear(failed('missing'));
  }
});

/** Ours with the settings of a repository, when `current` is where edits go now. */
function withSettings(source, current) {
  const state = inOurs({
    login: 'writer',
    workspace: current && inBlood(current),
  });
  ours.tell(state, {
    $: 'Github',
    _0: { $: 'Go', _0: { $: 'Repo', _0: source } },
  });
  // Each version has its own way to make up the name of a branch.
  if (!current?.base)
    state.github.dialog._0.writing = 'writer/gt-page/0123456789ab';
  return state;
}

const KINDS = ['New writing branch', 'Existing branch', 'Pull request'];
const INTERVALS = [
  'Manually',
  'Every minute',
  'Every 5 minutes',
  'Every 15 minutes',
];

test('the settings of a repository say where edits go, and when', async (t) => {
  t.mock.method(crypto, 'randomUUID', () => '01234567-89ab-cdef');
  const { answer, fail } = network(t);
  const states = all({
    isPrivate: YES_NO,
    current: [
      undefined,
      { ...MAIN, base: 'main' },
      { ...MAIN, base: 'main', interval: 15 },
      { ...MAIN, branch: 'docs/<edit>', interval: 1 },
      { ...FORK, repo: space.repo },
    ],
  });
  for (const [i, { isPrivate, current }] of states.entries()) {
    const source = { ...space.source, private: isPrivate };
    const props = {
      login: 'writer',
      source,
      current,
      save() {},
      changeRepo() {},
      close() {},
    };
    const state = withSettings(source, current);
    const both = new Both(
      { isPrivate, current },
      state,
      theirs.GitHubSettings,
      props
    );
    const canPress = (name) => both.screen.controls().includes(name);
    for (const kind of [...KINDS, ...KINDS]) {
      if (canPress(kind)) await both.press(kind);
      for (const interval of INTERVALS)
        if (canPress(interval)) await both.press(interval);
    }
    const number = 'Pull request URL or number';
    both.write(number, ' ');
    both.write(number, 'no <number>');
    await both.give(failed('badPull'));
    both.write(number, '#12');
    await both.give();
    fail('missing');
    await both.hear(failed('missing'));

    await both.press('Existing branch');
    both.write('Branch name', 'docs/other');
    await both.press('Every minute');
    both.write('Branch name', '');
    await both.press('Browse branches');
    fail('denied');
    await both.hear(failed('denied'));
    await both.press('Browse branches');
    // One of the lists is as long as a page of them can be.
    const names = Array.from(
      { length: i ? 9 : 199 },
      (_, n) => `chapter/<${n}>`
    );
    answer({ branches: ['main', ...names], more: true });
    await both.hear({
      $: 'Branches',
      _0: { names: ['main', ...names], more: true },
    });
    await both.press('chapter/<3>');
    await both.press('More branches');
    fail('unavailable');
    await both.hear(failed('unavailable'));
    await both.press('More branches');
    const last = ['chapter/<3>', 'last'];
    answer({ branches: last, more: false });
    await both.hear({ $: 'Branches', _0: { names: last, more: false } });
    await both.press('last');
    await both.give();
  }
});

// The dialogs that show edits before they get to GitHub, about everything that they can be about and through all that can
// happen in them. The original's own tests look for some of the texts (`github-push-dialog.test.ts`, `dialogs.test.ts`).
// Here all that both show is the same, and what can be pressed.
import { test } from 'node:test';
import {
  Both,
  FORK,
  MAIN,
  done,
  failed,
  network,
  withDialog,
} from './both.mjs';
import { YES_NO, all, inBlood, ours, space, theirs } from './states.mjs';

const SHA = 'a'.repeat(40);
const edit = (path, text, original) => ({
  id: path,
  path,
  original,
  text,
  content: {},
});
const CHANGED = edit('docs/intro.md', 'After', 'Before');
const ADDED = edit('docs/<excerpt>.mdx', '<Note />');
const EMPTY = edit('docs/<excerpt>.mdx', '');

/** Ours with a review of these edits, which are ready now. */
function reviewed(workspace, edits, isPull) {
  const review = { workspace: inBlood(workspace), isPull, waits: 1, error: '' };
  const state = withDialog('Review', review, workspace);
  const lines = edits.map(({ original, text }) =>
    ours.lines(original ?? '', text)
  );
  ours.tell(
    state,
    done(1, { $: 'Prepared', edits: { list: edits, undone: [] }, lines })
  );
  return state;
}
/** A push of the original, which waits until somebody says what comes of it. */
function pushing() {
  const own = {};
  const submit = () =>
    new Promise((yes, no) => Object.assign(own, { yes, no }));
  const fail = (why) => own.no(new theirs.UserError(ours.textOf(why)));
  return { submit, fail, end: (commit) => own.yes(commit) };
}
/** What ours hears of a push. Without a commit, GitHub had all of it before. */
const pushed = (commit) => ({
  $: 'Pushed',
  result: commit ? { $: 'Commit', _0: commit } : 'UpToDate',
  time: '',
  edits: [],
});

test('a push says what gets where, and how it went', async () => {
  const states = all({
    workspace: [
      MAIN,
      { ...MAIN, base: 'main' },
      { ...MAIN, branch: 'docs/<edit>' },
      { ...MAIN, project: true, published: 1042 },
      FORK,
    ],
    changes: [[], [CHANGED], [ADDED], [EMPTY], [CHANGED, ADDED]],
  });
  for (const { workspace, changes } of states) {
    const { submit, fail, end } = pushing();
    const both = new Both(
      { workspace, changes },
      reviewed(workspace, changes, false),
      theirs.GitHubPush,
      { workspace, changes, submit, close() {} }
    );
    if (!changes.length) continue;
    for (const text of ['', '  ', ' Say “why” '])
      both.write('Commit message', text);
    await both.give();
    fail('Conflict');
    await both.hear(failed('conflict'));
    await both.give();
    const commit = changes.length > 1 ? SHA : '';
    end(commit);
    await both.hear(pushed(commit));
  }
});

test('a pull request says what gets into it, and goes on where it failed', async (t) => {
  const { answer, fail } = network(t);
  const states = all({
    isPrivate: YES_NO,
    base: [undefined, 'main'],
    repo: [space.repo, `writer/${'n'.repeat(95)}`],
    changes: [[], [CHANGED], [CHANGED, ADDED]],
  });
  for (const { isPrivate, base, repo, changes } of states) {
    const source = { name: repo, branch: 'ma<in>', private: isPrivate };
    const workspace = { ...MAIN, project: true, source, repo, base };
    const push = pushing();
    const both = new Both(
      { workspace, changes },
      reviewed(workspace, changes, true),
      theirs.GitHubPull,
      { workspace, changes, submit: push.submit, created() {}, close() {} }
    );
    if (!changes.length && base) continue;
    for (const text of ['', 'x'.repeat(300), 'A "title"'])
      both.write('Pull request title', text);
    both.write('Description (optional)', 'One\n\n<b>two</b>');
    await both.press('Create as draft');
    await both.give();
    if (changes.length) {
      push.fail('Conflict');
      await both.hear(failed('conflict'));
      await both.give();
      push.end(SHA);
      await both.hear(pushed(SHA));
    }
    fail('unavailable');
    await both.hear(failed('unavailable'));
    await both.give();
    const pull = {
      number: 1042,
      title: 'A "title"',
      url: 'https://github.com/writer/notes/pull/1042',
    };
    answer(pull);
    await both.hear({ $: 'Created', _0: pull });
  }
});

test('a commit is reviewed before anybody can give the command', async () => {
  const at = {
    repo: space.repo,
    branch: 'docs/update',
    path: 'docs/<page>.mdx',
  };
  const text = '# A\n\n<Note />\n';
  const lines = ours.lines('# A\n\nOne\n', text);
  const states = all({
    kind: [undefined, 'Current', 'Conflict', 'Changes'],
    isUnverified: YES_NO,
    error: ['', 'No <answer>'],
    busy: YES_NO,
  });
  for (const { kind, isUnverified, error, busy } of states) {
    // Then it says that it looks at the file, which isn't this dialog.
    if (!kind && !error) continue;
    const empty = { first: '', message: '', accepted: '', error: '' };
    const form = {
      id: 'a',
      seen: 0,
      login: 'writer',
      waits: 1,
      isQuiet: false,
      ...empty,
    };
    const state = withDialog('Commit', form);
    const outcome =
      kind === 'Changes' ? { $: kind, text, lines, isUnverified } : kind;
    if (kind)
      ours.tell(
        state,
        done(1, { $: 'Compared', _0: { at, sha: SHA, there: 'x', outcome } })
      );
    Object.assign(state.github.dialog._0, {
      error,
      waits: busy ? 2 : undefined,
    });
    const review = kind && {
      kind: kind.toLowerCase(),
      target: { ...at, sha: SHA, text: 'x' },
      text,
      lines: lines.map((line) => ({ kind: line.mark, text: line.text })),
      unverified: isUnverified,
    };
    const props = {
      login: 'writer',
      review,
      error,
      busy,
      close() {},
      submit() {},
    };
    const both = new Both(
      { kind, isUnverified, error, busy },
      state,
      theirs.CommitForm,
      props
    );
    if (kind !== 'Changes' || error || busy) continue;
    for (const text of ['', ' ', 'Say "why"']) {
      both.write('Commit message', text);
      if (isUnverified) await both.press('This draft has no saved original');
    }
  }
});

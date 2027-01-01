// The row, the settings and the window after a sign-in, in every state that they can be in. The original and ours show the
// same, and what can be pressed is the same and does the same.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from '../../../../../tools/bloodjs/test/build.mjs';
import { plain } from '../../../test/html.mjs';
import { AS_APP, original } from '../../../test/original.mjs';
import { PERSON } from '../../../test/ours.mjs';
import { Screen, element } from '../../../test/react.mjs';

const theirs = await original(
  `export { PangramConnection } from './PangramConnection';
export { ConnectionSetups } from './ConnectionSetup';
export { pangramProblems as problems } from '../library/pangram';
export { pangram as texts } from '../library/messages.en-US';
export { pangramDialog as dialog } from './messages.en-US';`,
  { folder: 'workspace', define: AS_APP }
);
const { fast: ours } = await build(
  `
pub fn start() -> page.State {
    provide { host.Settings.Brief, chatgpt.Memory.Brief, pangram.Memory.Brief } {
        let s = page.start(1440.0, false)
        page.connections.add(mut s, "active:x")
        s
    }
}
pub fn tell(mut s: page.State, msg: page.Msg) {
    let c = view.Commands<page.Msg, page.Job>.none()
    page.on(mut s, msg.clone(), mut c)
}
fn shown(mut v: view.View<page.Msg>, s: page.State) {
    if s.pangram is .Some(own) { page.connections.pangram.button(mut v, own, s.files.is_ready) }
    page.connections.setups(mut v, s)
    page.connections.dialogs(mut v, s)
}
${PERSON}`,
  ['chatgpt', 'host', 'page', 'pangram', 'view'],
  { onlyFast: true }
);

const TROUBLES = [
  'Login',
  'Listen',
  'Expired',
  'Credits',
  'Access',
  'Limit',
  'Storage',
  'Logout',
  'Invalid',
  'Unverified',
  'Failed',
];
const ONE_OR_NONE = [undefined, 'some'];
const YES_NO = [true, false];
/** Why a document isn't checked, and the name of what the original says about that. */
const WHY = { Sharing: 'restricted', OwnEditor: 'custom' };
const BARRIERS = [undefined, ...Object.keys(WHY)];

/** Every way to choose one of each. */
const all = (choices) =>
  Object.entries(choices).reduce(
    (made, [name, values]) =>
      made.flatMap((one) => values.map((value) => ({ ...one, [name]: value }))),
    [{}]
  );
let turn = 0;
/** Another trouble each time. */
const trouble = (is) => is && TROUBLES[turn++ % TROUBLES.length];
const STATES = [
  { isReady: false },
  // Nobody is signed in.
  ...all({ isReady: [true], error: ONE_OR_NONE }),
  { isReady: true, deed: 'SignIn' },
  { isReady: true, isSigningIn: true },
  // The window after a sign-in, which shows that a document can't be checked as little as the row does.
  ...all({
    isReady: [true],
    isConnected: [true],
    isAutomatic: [false],
    setup: YES_NO,
    barrier: BARRIERS,
  }),
  // The settings, or only their row.
  ...all({
    isReady: [true],
    isConnected: [true],
    isAutomatic: YES_NO,
    settings: [undefined, ...YES_NO],
    deed: [undefined, 'Turn', 'SignOut'],
    error: ONE_OR_NONE,
    isChecking: YES_NO,
    problem: ONE_OR_NONE,
    barrier: BARRIERS,
  }).filter(
    (s) =>
      // Documents are only checked when nothing else goes on. What is wrong with the last check is gone by the next one.
      !(
        (s.isChecking || s.problem) &&
        (!s.isAutomatic || s.deed || s.barrier)
      ) &&
      !(s.isChecking && s.problem) &&
      !(s.deed && s.error)
  ),
].map((s) => ({ ...s, error: trouble(s.error), problem: trouble(s.problem) }));

/** Ours in this state. */
function inOurs(s) {
  const state = ours.start();
  const { pangram: own } = state;
  state.files.isReady = s.isReady;
  own.isConnected = !!s.isConnected;
  own.isAutomatic = !!s.isAutomatic;
  for (const name of ['barrier', 'deed', 'error', 'setup', 'settings'])
    own[name] = s[name];
  if (s.isSigningIn || s.deed === 'SignIn')
    own.signIn = { until: 0, step: 'Starting' };
  own.watch.problem = s.problem;
  if (s.isChecking) own.watch.run = { id: 1, text: '', digest: '' };
  return state;
}

/** The original in this state. `said` is what it asks of the account. */
function inTheirs(s) {
  const said = [];
  const screen = new Screen(() => [
    element(theirs.PangramConnection, { key: 'row', account }),
    account &&
      element(theirs.ConnectionSetups, { key: 'setup', pangram: account }),
  ]);
  let account = accountOf({ ...s, deed: undefined, barrier: undefined }, said);
  if (s.settings !== undefined) {
    assert.ok(screen.press(theirs.dialog.settings));
    if (s.settings !== s.isAutomatic)
      assert.ok(screen.press(theirs.dialog.automatic));
  }
  account = s.isReady ? accountOf(s, said) : undefined;
  screen.change();
  return { screen, said };
}
function accountOf(s, said) {
  const says =
    (name) =>
    (...given) => {
      said.push([name, ...given.filter((one) => typeof one !== 'object')]);
      return Promise.resolve(false);
    };
  const about = (why) => (why ? theirs.problems[why.toLowerCase()] : '');
  return {
    connected: !!s.isConnected,
    enabled: !!s.isAutomatic,
    pending: !!s.isSigningIn,
    busy: !!s.deed,
    error: about(s.error),
    problem: about(s.problem),
    scanning: !!s.isChecking,
    unavailable: theirs.texts[WHY[s.barrier]] ?? '',
    update: says('update'),
    stop: says('stop'),
    clearError: says('clearError'),
    connect: says('connect'),
    end: says('end'),
    setup: {
      open: s.setup !== undefined,
      on: s.setup ?? true,
      choose: says('choose'),
      leave: says('leave'),
    },
  };
}

/** What the original asks of its account when ours hears this. What it only keeps for its dialog has no line. */
function asks(s, msg) {
  if (msg === 'Nothing') return [];
  assert.equal(msg.$, 'Pangram');
  const own = msg._0;
  const name = typeof own === 'string' ? own : `${own.$} ${own._0.$ ?? own._0}`;
  const means = {
    Press: s.isConnected ? [] : [['connect']],
    Cancel: [['end']],
    'Setup Choose': [['choose', own._0?._0]],
    'Setup Leave': [['leave']],
    'Setup Disconnect': [['end']],
    'Settings Choose': [],
    'Settings Save': [['update', s.settings ? 'enable' : 'disable']],
    'Settings StopCheck': [['stop']],
    'Settings Disconnect': [['update', 'logout']],
    'Settings Close': [['clearError']],
  };
  assert.ok(name in means, name);
  return means[name];
}

test('every state looks the same and does the same', (t) => {
  let presses = 0;
  const names = new Set();
  for (const s of STATES) {
    const shown = JSON.stringify(s);
    const { screen } = inTheirs(s);
    assert.equal(plain(ours.html(inOurs(s))), plain(screen.html()), shown);
    const controls = ours.controls(inOurs(s));
    assert.deepEqual(controls, screen.controls(), shown);
    for (const name of [...controls, 'Escape']) {
      const [state, { screen, said }] = [inOurs(s), inTheirs(s)];
      said.length = 0;
      const msg =
        name === 'Escape' ? ours.dismiss(state) : ours.press(state, name);
      const isHeard = name === 'Escape' ? screen.dismiss() : screen.press(name);
      assert.equal(msg !== undefined, isHeard, `${name} in ${shown}`);
      if (!isHeard) continue;
      presses += 1;
      names.add(name);
      assert.deepEqual(said, asks(s, msg), `${name} in ${shown}`);
      // What the original only keeps for its dialog shows at once.
      if (said.length && said[0][0] !== 'clearError') continue;
      ours.tell(state, msg);
      assert.equal(
        plain(ours.html(state)),
        plain(screen.html()),
        `after ${name} in ${shown}`
      );
    }
  }
  t.diagnostic(
    `${STATES.length} states, ${presses} presses on ${names.size} controls`
  );
});

// The button in the bar and the settings in every state of an update. The original and ours show the same, and what can be
// pressed is the same and does the same.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from '../../../../tools/bloodjs/test/build.mjs';
import { plain } from '../../test/html.mjs';
import { AS_APP, original } from '../../test/original.mjs';
import { PERSON } from '../../test/ours.mjs';
import { Screen, element } from '../../test/react.mjs';

const theirs = await original(
  `export { SettingsControl } from './SettingsDialog';
export { updates as texts } from './messages.en-US';`,
  {
    folder: 'workspace',
    define: { ...AS_APP, 'import.meta.env.GT_GRADER_VERSION': '"4.5.6"' },
  }
);
const { fast: ours } = await build(
  `
pub fn start(phase: updates.Phase, is_saving: bool, is_open: bool) -> page.State {
    provide { host.Settings.Brief } {
        let s = page.start(1440.0, false)
        let own = updates.State.new("1.2.3")
        own.phase = phase.clone()
        s.updates = .Some(own)
        s.frame.settings = page.frame.Settings { is_open, versions: page.frame.Versions { app: "0", grader: "4.5.6" } }
        if is_saving { s.files.saving.open.push(page.files.Attempt { id: "a", turn: 1, status: .Saving }) }
        s
    }
}
/// What GT Page does about a message, in the words of the original, and how the state is then.
pub fn tell(mut s: page.State, msg: page.Msg) -> Vec<str> {
    let c = view.Commands<page.Msg, page.Job>.none()
    page.on(mut s, msg.clone(), mut c)
    let asked: Vec<str> = []
    for work in c.work {
        if work is .Run(.Update(own)) { asked.push(match own { .Check { .. } => "check", .Download => "download", .Restart => "install", _ => "?" }) }
    }
    asked
}
fn shown(mut v: view.View<page.Msg>, s: page.State) {
    page.frame.settings(mut v, s)
    page.update.button(mut v, s)
}
${PERSON}`,
  ['host', 'page', 'updates', 'view'],
  { onlyFast: true }
);

const release = {
  version: '1.3.0',
  file: { name: 'GT-Page-macOS-universal.zip', size: 1, sha512: '' },
};
const current = '1.2.3';
const version = '1.3.0';
/** Each phase as the original has it and as ours has it. */
const PHASES = [
  [{ phase: 'idle' }, 'Idle'],
  [{ phase: 'checking' }, 'Checking'],
  [{ phase: 'current' }, 'Current'],
  [
    { phase: 'available', version },
    { $: 'Available', _0: release },
  ],
  ...[0, 7, 34, 100].map((percent) => [
    { phase: 'downloading', version, percent },
    { $: 'Downloading', release, percent },
  ]),
  [
    { phase: 'ready', version },
    { $: 'Ready', _0: release },
  ],
  [
    { phase: 'installing', version },
    { $: 'Installing', _0: release },
  ],
  ...['Check', 'Download', 'Install'].map((step) => [
    { phase: 'error', action: step.toLowerCase() },
    { $: 'Failed', _0: step },
  ]),
];

/** The original in this state. `said` is what it asks the main process. */
function inTheirs(state, isSaving, isOpen) {
  const said = [];
  const says = (name) => () => void said.push(name);
  const now = { current, ...state };
  window.gtPageUpdates = {
    listen(tell) {
      tell(now);
      return () => {};
    },
    onOpen: () => () => {},
    check: says('check'),
    download: says('download'),
    install: says('install'),
  };
  let open = isOpen;
  const setOpen = (next) => {
    open = next;
    screen.change();
  };
  const screen = new Screen(() =>
    element(theirs.SettingsControl, {
      open,
      setOpen,
      // React only looks at what kind of node it is.
      toolbar: { nodeType: 1 },
      restartBlocked: isSaving ? theirs.texts.saveFirst : undefined,
    })
  );
  return { screen, said };
}

test('every state looks the same and does the same', (t) => {
  let presses = 0;
  for (const [state, phase] of PHASES)
    for (const isSaving of [false, true])
      for (const isOpen of [false, true]) {
        const shown = JSON.stringify({ ...state, isSaving, isOpen });
        const inOurs = () => ours.start(phase, isSaving, isOpen);
        const { screen } = inTheirs(state, isSaving, isOpen);
        assert.equal(plain(ours.html(inOurs())), plain(screen.html()), shown);
        // The original listens to a button that can't do anything now, and then does nothing.
        const controls = screen.controls();
        for (const name of isOpen ? [...controls, 'Escape'] : controls) {
          const own = inOurs();
          const { screen, said } = inTheirs(state, isSaving, isOpen);
          const isEscape = name === 'Escape';
          if (isEscape) screen.dismiss();
          else screen.press(name);
          const msg = isEscape ? ours.dismiss(own) : ours.press(own, name);
          assert.deepEqual(msg ? ours.tell(own, msg) : [], said, shown + name);
          const after = `after ${name} in ${shown}`;
          assert.equal(plain(ours.html(own)), plain(screen.html()), after);
          presses += 1;
        }
      }
  t.diagnostic(`${PHASES.length * 4} states, ${presses} presses`);
});

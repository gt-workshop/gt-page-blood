// Plays random events to the original's updater and to ours, and compares what each is doing after every one.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { desktopUpdates } from '../../../apps/desktop/src/updates.ts';
import {
  updateFile,
  updateIndexes,
  updateTargets,
} from '../../../apps/page/src/library/updateFiles.ts';
import { native } from '../../../tools/bloodjs/test/native.mjs';
import {
  chance,
  pick,
  random,
  seed,
  some,
} from '../../library/test/random.mjs';

// What electron-updater reads the lists and compares the versions with.
const desktop = createRequire(
  new URL('../../../apps/desktop/package.json', import.meta.url)
);
const updater = createRequire(desktop.resolve('electron-updater'));
const [yaml, semver] = [updater('js-yaml'), updater('semver')];

const CURRENT = '1.4.2';
const SYSTEM = '25.6.0';

const ask = native(
  `
pub fn answer(question: str) -> str {
    let lines = question.split("\\u{1}")
    let installer = installers.find(lines[0]) ?? .Macos
    let s = updates.State.new("${CURRENT}")
    let out = ""
    for line in lines[1..lines.len()] {
        let end = line.find(" ") ?? line.len()
        let rest = line[std.num.min(end + 1, line.len())..line.len()].clone()
        let msg: updates.Msg = match line[0..end] {
            "check" => .Check { is_asked: true }
            "look" => .Check { is_asked: false }
            "list" => .Checked(updates.read_list(rest, updates.Here { version: "${CURRENT}", installer, kernel: "${SYSTEM}" }))
            "nothing" => .Checked(.Trouble)
            "download" => .Download
            "grown" => .Grown(std.num.parse_u32(rest) ?? 0)
            "whole" => .Downloaded { is_whole: true }
            "broken" => .Downloaded { is_whole: false }
            "restart" => .Restart
            "stay" => .Stay
            "closed" => .Closed
            _ => .Refused
        }
        let was_ready = s.phase is .Ready(_)
        let job = match s.on(move msg) {
            .None => if was_ready && s.phase is .Installing(_) { "close" } else { "" }
            .Some(.Check) => "check"
            .Some(.Download(r)) => "download \${r.file.name} \${r.file.sha512}"
            .Some(.Install(_)) => "install"
        }
        out.push("\${said(s.phase)}|$job\\n")
    }
    out
}
fn said(phase: updates.Phase) -> str {
    match phase {
        .Idle => "idle"
        .Checking => "checking"
        .Current => "current"
        .Available(r) => "available \${r.version}"
        .Downloading { release, percent } => "downloading \${release.version} $percent"
        .Ready(r) => "ready \${r.version}"
        .Installing(r) => "installing \${r.version}"
        .Failed(.Check) => "error check"
        .Failed(.Download) => "error download"
        .Failed(.Install) => "error install"
    }
}
`,
  ['installers', 'updates']
);

const digest = () =>
  Array.from({ length: 86 }, () => pick([...'abcXYZ0189+/'])).join('') + '==';

/** A list, mostly as our packager writes it. */
function list(target) {
  const siblings = updateTargets.filter(
    (key) => updateIndexes[key] === updateIndexes[target]
  );
  const names = chance(0.9)
    ? siblings.map(updateFile)
    : some(0, 3, () =>
        pick([
          ...updateTargets.map(updateFile),
          'https://example.com/GT-Page-Windows.exe',
          '../GT-Page-Windows.exe',
        ])
      );
  const info = {
    version: pick([
      ...['1.5.0', '1.5.0', '1.4.3', '1.4.10', '2.0.0', '10.0.0'],
      ...[CURRENT, '1.4.1', '1.3.9', '0.9.0'],
      ...(chance(0.3) ? ['1.5.0-beta.1', '1.5', 'v1.5.0', '01.5.0', 7] : []),
    ]),
    files: names.map((url) => ({
      url,
      sha512: chance(0.97) ? digest() : pick(['', 'abc', digest() + '=']),
      size: 1 + random(1e8),
    })),
    path: names[0] ?? '',
    sha512: digest(),
    releaseDate: new Date(random(2 ** 31) * 1000).toISOString(),
    ...(chance(0.05) && { packages: {} }),
    ...(chance(0.1) && {
      minimumSystemVersion: pick(['24.0.0', SYSTEM, '25.6.1', '26.0.0']),
    }),
  };
  return chance(0.5) ? JSON.stringify(info) : yaml.dump(info);
}

/** What electron-updater makes of a list before the original sees it. */
function checked(text) {
  const updateInfo = yaml.load(text);
  const version = semver.parse(updateInfo.version);
  if (!version) throw new Error('This is not valid semver');
  const { minimumSystemVersion: least } = updateInfo;
  return {
    updateInfo,
    isUpdateAvailable:
      !(least && semver.lt(SYSTEM, least)) && semver.gt(version, CURRENT),
  };
}

const said = ({ phase, version, percent, action }) =>
  [phase, version, percent, action].filter((x) => x !== undefined).join(' ');

/** Plays some events to the original, and gives what it does and what was played. */
async function play(target) {
  let calls = [];
  const wait = {};
  const driver = {
    on: (event, callback) => (driver[event] = callback),
    checkForUpdates() {
      calls.push('check');
      return new Promise(
        (resolve, reject) => (wait.check = { resolve, reject })
      );
    },
    downloadUpdate() {
      const name = updateFile(target);
      const file = wait.info.files.find(({ url }) => url === name);
      calls.push(`download ${name} ${file.sha512}`);
      return new Promise(
        (resolve, reject) => (wait.download = { resolve, reject })
      );
    },
    quitAndInstall: () => calls.push('install'),
  };
  const updates = desktopUpdates(driver, CURRENT, target, () => {});
  const events = {
    check: () => void updates.check(),
    look: () => void updates.check(true),
    nothing: () => wait.check?.reject(new Error('Offline')),
    list(text) {
      if (!wait.check || updates.state.phase !== 'checking') return;
      try {
        const result = checked(text);
        wait.info = result.updateInfo;
        wait.check.resolve(result);
      } catch (error) {
        wait.check.reject(error);
      }
    },
    download: () => void updates.download(),
    grown: (percent) =>
      driver['download-progress']({ percent: Number(percent) }),
    whole: () => wait.download?.resolve([]),
    broken: () => wait.download?.reject(new Error('Integrity check failed')),
    restart: () => updates.restart(() => calls.push('close')),
    stay: () => updates.keepEditing(),
    closed: () => void updates.installAfterClose(),
    refused: () => driver.error(),
  };
  // Mostly what comes next, so that many of them get to the end.
  const next = {
    idle: ['check', 'look'],
    current: ['check', 'look'],
    checking: ['list', 'list', 'list', 'nothing', 'check'],
    available: ['download'],
    downloading: ['grown', 'grown', 'whole', 'whole', 'broken'],
    ready: ['restart'],
    installing: ['stay', 'closed', 'refused'],
    error: ['check', 'look'],
  };
  const played = [target];
  const states = [];
  for (let i = 0; i < 25; i++) {
    const name = chance(0.8)
      ? pick(next[updates.state.phase])
      : pick(Object.keys(events));
    const argument = {
      list: () => list(target),
      grown: () => `${random(130)}`,
    }[name]?.();
    played.push(argument === undefined ? name : `${name} ${argument}`);
    calls = [];
    events[name](argument);
    await setImmediate();
    states.push(`${said(updates.state)}|${calls.join(', ')}`);
  }
  return { played, states };
}

test('our updater does the same as the original for random events', async () => {
  const rounds = [];
  for (let i = 0; i < 2000; i++) rounds.push(await play(pick(updateTargets)));
  const answers = ask(rounds.map(({ played }) => played.join('\u0001')));
  for (const [i, { played, states }] of rounds.entries())
    assert.deepEqual(
      answers[i].split('\n').slice(0, -1),
      states,
      `seed ${seed}: ${played.join('\n')}`
    );
  // The rounds reach everything.
  const seen = new Set(
    rounds.flatMap(({ states }) => states.map((s) => s.split(/[ |]/)[0]))
  );
  assert.equal(seen.size, 8);
});

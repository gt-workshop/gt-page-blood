// Whole sessions with the account, played against the same made-up GitHub as the original's. Every answer has to be the
// same, and so does every request: its address, headers and body, and its place among the others.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGitHub } from '../../../apps/desktop/src/github.ts';
import {
  createDevice,
  gtPageClientId,
} from '../../../apps/desktop/src/githubDevice.ts';
import { appOrigin } from '../../../apps/page/src/library/platform.ts';
import { build } from '../../../tools/bloodjs/test/build.mjs';
import { random, seed } from './random.mjs';
import { contents, paths, Server } from './server.mjs';

const { fast } = await build(
  `
@derive(json.Json)
struct Step {
    action: str
    page: u32 = 0
    number: u32 = 0
    login: str = ""
    repo: str = ""
    branch: str = ""
    path: str = ""
    base: Option<str>
    sha: Option<str>
    text: str = ""
    message: str = ""
    title: str = ""
    body: str = ""
    draft: bool = false
    files: Vec<File> = []
}
@derive(json.Json)
struct File { path: str, sha: Option<str>, text: str }

/// Does what \`next\` says, and tells it each time what came of it.
pub fn play(next: fn(move str) -> str, reply: js.Fn<fn(str) -> str>) {
    provide { Served(reply), host.Secrets.Brief, host.Browser.Told({ move _page => host.Visit { id: 0, path: "", query: "" } }), github.Session.Of(github.APP), At } {
        let last = ""
        while true {
            let step = next(last.clone())
            if step.is_empty() { break }
            last = try { act(json.decode<Step>(step)?)? } catch {
                json.Bad { at, wanted } => "a step has no $wanted at $at"
                f => one("error", json.text("\$f".lower().replace("failure.", "")))
            }
        }
    }
}
/// The time of \`Date.now\`, which the test sets.
priv fn time() -> f64 { js.expr("Date.now()") }
priv layer At: std.sys.Clock {
    fn now() -> u64 { time().to_u64() * 1000000 }
    fn wall() -> std.time.Timestamp { std.time.Timestamp { ns: time().to_i64() * 1000000 } }
    fn zone_offset(_t: std.time.Timestamp) -> i64 fails { std.sys.IoError } { 0 }
    fn sleep(_d: std.time.Duration) {}
}
@derive(json.Json)
struct Asked { method: str, url: str, headers: Vec<Vec<str>>, body: str, redirect: str }
@derive(json.Json)
struct Answer { status: u32, headers: Vec<Vec<str>>, body: str }
/// The server of the test.
priv layer Served(reply: js.Fn<fn(str) -> str>): host.Net {
    fn send(move r: host.Request) -> host.Response fails { host.NoAnswer } {
        let asked = Asked { method: "\${r.method}".replace("Method.", "").upper(), url: r.url, headers: [[a.clone(), b.clone()] for (a, b) in r.headers], body: r.body, redirect: if r.redirects == .Refuse { "error" } else { "follow" } }
        let answer = reply.call1(json.encode(asked))
        if answer.is_empty() { fail .Unreachable { detail: "gone" } }
        let got = json.try_decode<Answer>(answer) ?? fail .Late
        host.Response { status: got.status, headers: [(pair[0].clone(), pair[1].clone()) for pair in got.headers], body: got.body }
    }
}
fn one(key: str, move value: json.Value) -> str {
    let o = json.object()
    o.put(key, move value)
    o.done().write()
}
fn all(move pairs: Vec<(str, json.Value)>) -> str {
    let o = json.object()
    for (key, value) in move pairs { o.put(key, move value) }
    o.done().write()
}
fn texts_of(items: Vec<str>) -> json.Value { json.list([json.text(x) for x in items]) }
fn shown(r: library.Repo) -> json.Value {
    let o = json.object()
    o.put("name", json.text(r.name))
    o.put("branch", json.text(r.branch))
    o.put("private", json.boolean(r.private))
    o.done()
}
fn act(move s: Step) -> str needs { host.Net, host.Browser, host.Secrets, github.Session, std.sys.Clock } fails { github.Failure } {
    match s.action {
        "start" => {
            let made = github.start()?
            all([("code", json.text(made.code)), ("interval", json.number(made.interval.to_f64()))])
        }
        "poll" => if github.poll()? is .Some(login) { one("login", json.text(login)) } else { "{}" }
        "disconnect" => {
            github.disconnect()?
            "{}"
        }
        "repos" => {
            let found = github.repos(s.page)?
            all([("repos", json.list([shown(r) for r in found.repos])), ("more", json.boolean(found.more)), ("canInstall", json.boolean(found.can_install))])
        }
        "repo" => shown(github.repo(s.repo)?).write()
        "branches" => {
            let found = github.branches(s.repo, s.page)?
            all([("branches", texts_of(found.names)), ("more", json.boolean(found.more))])
        }
        "branch" => one("sha", json.text(github.branch(s.repo, s.branch)?))
        "pull" => {
            let p = github.open_pull(s.repo, s.number)?
            all([("repo", json.text(p.repo)), ("branch", json.text(p.branch)), ("title", json.text(p.title)), ("files", texts_of(p.files))])
        }
        "files" => one("files", texts_of(github.files(s.repo, s.branch)?))
        "read" => {
            let file = github.read(github.Place { repo: s.repo, branch: s.branch, path: s.path })?
            all([("text", json.text(file.text)), ("sha", json.text(file.sha))])
        }
        "commit" => {
            let made = github.commit(github.Place { repo: s.repo, branch: s.branch, path: s.path }, s.sha ?? "", s.text, s.message)?
            all([("sha", json.text(made.sha)), ("commit", json.text(made.commit))])
        }
        "push" => {
            let files = [github.Change { path: f.path, sha: f.sha, text: f.text } for f in move s.files]
            one("commit", json.text(github.push(github.Push { login: s.login, repo: s.repo, branch: s.branch, base: s.base, files, message: s.message })?))
        }
        _ => {
            let made = github.create_pull(github.NewPull { login: s.login, repo: s.repo, branch: s.branch, base: s.base ?? "", title: s.title, body: s.body, draft: s.draft })?
            all([("number", json.number(made.number.to_f64())), ("title", json.text(made.title)), ("url", json.text(made.url))])
        }
    }
}`,
  ['github'],
  { onlyFast: true }
);

/** A person who does things in an order that a seed decides, and remembers what came of it. */
class Session {
  now = 1_700_000_000_000;
  log = [];
  read = [];
  constructor(number, steps, options) {
    this.r = random(number);
    this.server = new Server(random(number + 1), options);
    this.left = steps;
  }
  next = (last) => {
    if (last) this.hear(JSON.parse(last));
    if (!this.left--) return '';
    this.now += this.r.pick([0, 1000, 5000, 5000, 10000, 60000]);
    if (this.r.chance(0.05)) this.now += 900_000;
    if (this.r.chance(0.1)) this.server.interfere();
    this.step = this.choose();
    return JSON.stringify(this.step);
  };
  hear(result) {
    const requests = this.server.requests.splice(0);
    this.log.push({ step: this.step, result, requests });
    const { action, path, repo, branch } = this.step;
    if (action === 'read' && result.sha)
      this.read.push({ path, repo, branch, sha: result.sha });
    if (result.login) this.signedIn = true;
    if (
      ['login', 'disconnected', 'expired', 'cancelled'].includes(result.error)
    )
      this.signedIn = false;
  }
  choose() {
    const { r, server } = this;
    if (!this.signedIn && r.chance(0.9))
      return { action: r.pick(['start', 'poll', 'poll', 'poll']) };
    const repo = r.chance(0.95)
      ? r.pick(server.repos).name
      : r.pick(['EXAMPLE/Manual', 'nobody/none', '../x', 'a/b/c', 'x', 'a/..']);
    const known = server.repos.find(({ name }) => name === repo);
    const branch = r.chance(0.9)
      ? r.pick([
          'work/edits',
          known?.branch ?? 'main',
          'work',
          'ü#%',
          'test-writer/gt-page/123abc',
        ])
      : r.pick(['none', '../main', 'x y', 'a..b', '-x', 'x.lock', '']);
    const place = { repo, branch };
    const path = r.chance(0.9)
      ? r.pick(paths)
      : r.pick([
          '../x.md',
          'docs/none.md',
          '/a.md',
          'docs/.git/a.md',
          'a\u0000.md',
          'x'.repeat(5000) + '.md',
        ]);
    const message = r.pick(
      r.chance(0.9)
        ? ['Edit', '  Edit \n', 'Ένα']
        : [' ', 'm'.repeat(1001), 'a\0b']
    );
    const text = r.chance(0.97)
      ? r.pick(contents) + r.below(100)
      : r.pick(['a\0', 'é'.repeat(524289)]);
    const login = r.chance(0.95) ? server.login : 'other';
    const writing =
      server.login +
      '/gt-page/' +
      r.pick(r.chance(0.9) ? ['123abc', '456def', '789'] : ['a/b', 'A', '']);
    const action = r.pick(
      [
        'repos',
        'repo',
        'branches',
        'branch',
        'pull',
        'files',
        'read',
        'read',
        'read',
        'read',
        'read',
        'commit',
        'commit',
        'push',
        'push',
        'push',
        'push',
        'createPull',
        'createPull',
        'start',
        'poll',
        'disconnect',
      ].filter(
        (name) => !['start', 'disconnect'].includes(name) || r.chance(0.2)
      )
    );
    const old =
      r.chance(0.9) && this.read.length
        ? r.pick(this.read)
        : { ...place, path, sha: 'a'.repeat(40) };
    switch (action) {
      case 'repos':
        return { action, page: r.below(4) };
      case 'branches':
        return { action, repo, page: r.below(3) };
      case 'pull':
        return { action, repo, number: r.below(6) };
      case 'read':
        return { action, ...place, path };
      case 'commit':
        return { action, ...old, text, message };
      case 'push': {
        const same = this.read.filter(
          (file) => file.repo === old.repo && file.branch === old.branch
        );
        const files = new Map(
          r
            .some(same, 4)
            .map(({ path, sha }) => [
              path,
              { path, sha, text: r.pick(contents) + r.below(100) },
            ])
        );
        for (const path of r.some(
          [
            'new.md',
            'docs/new/page.md',
            'README.md',
            'docs/Price #1.md/x.md',
            'a.txt',
          ],
          r.below(3)
        ))
          files.set(path, { path, sha: null, text });
        const step = {
          action,
          login,
          repo: old.repo,
          branch: old.branch,
          files: [...files.values()],
          message,
        };
        // The same push once more, as after an answer that got lost.
        const again = this.log
          .filter(({ step }) => step.action === 'push' && step.base)
          .at(-1)?.step;
        if (again && r.chance(0.3)) return again;
        return r.chance(0.5)
          ? step
          : { ...step, branch: writing, base: old.branch };
      }
      case 'createPull': {
        // Mostly for a branch that was pushed before.
        const pushed = this.log.filter(
          ({ step, result }) =>
            step.action === 'push' && step.base && result.commit
        );
        const own =
          pushed.length && r.chance(0.9)
            ? r.pick(pushed).step
            : { repo, branch: writing };
        const usual = server.repos.find(
          ({ name }) => name === own.repo
        )?.branch;
        return {
          action,
          login,
          repo: own.repo,
          branch: own.branch,
          base: r.chance(0.9) && usual ? usual : branch,
          title: r.pick(
            r.chance(0.9)
              ? ['A change', '  B ', 'Ünï']
              : ['', 'two\nlines', 't'.repeat(257)]
          ),
          body: r.pick(
            r.chance(0.9) ? ['', 'Why\n\nnot'] : ['b'.repeat(65537), 'a\0']
          ),
          draft: r.chance(0.5),
        };
      }
      default:
        return { action, ...place };
    }
  }
}

/** Plays a session with one of the versions, and says all that happened. */
async function play(number, steps, options, run) {
  const session = new Session(number, steps, options);
  const { now } = Date;
  Date.now = () => session.now;
  try {
    await run(session);
  } finally {
    Date.now = now;
  }
  return session.log;
}

async function original({ next, server }) {
  const { fetch } = globalThis;
  globalThis.fetch = server.fetch;
  const github = createGitHub(createDevice(gtPageClientId, async () => {}));
  for (let last = '', step; (step = next(last)); ) {
    const input = JSON.parse(step);
    const answer = await github.handle(
      new Request(appOrigin + '/github', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      })
    );
    last = await answer.text();
  }
  globalThis.fetch = fetch;
}

test('whole sessions ask and answer as the original does', async () => {
  console.log(`seed ${seed}`);
  const seen = {};
  for (let round = 0; round < 150; round++) {
    const options = [
      {},
      { calm: 1 },
      { calm: 1, most: 4 },
      { calm: 0.97, most: 3 },
    ][round % 4];
    const run = (version) => play(seed + round * 7, 60, options, version);
    const wanted = await run(original);
    for (const { step, result } of wanted) {
      const kind = `${step.action} ${result.error ?? 'ok'}`;
      seen[kind] = (seen[kind] ?? 0) + 1;
    }
    const got = await run(({ next, server }) => fast.play(next, server.reply));
    for (const [i, one] of wanted.entries())
      assert.deepEqual(got[i], one, `seed ${seed}, round ${round}, step ${i}`);
  }
  if (process.env.SHOW) console.log(seen);
});

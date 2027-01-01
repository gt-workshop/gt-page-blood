// Where edits go, compared with the original: people choose branches and pull requests, import repositories, open files,
// follow links and push, all on the same made-up GitHub. Every answer, text, saved setting and request has to be the same.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from '../../../tools/bloodjs/test/build.mjs';
import { inApp, library } from './app.mjs';
import { random, seed } from './random.mjs';
import { contents, paths, Server } from './server.mjs';

const { githubRequest } = await library('githubAccount');
const { createGitHubIntegration } = await library('githubIntegration');
const { projectFile, projectFiles } = await library('githubProject');
const { pushEdits } = await library('githubSync');
const { attachTarget, lookupTarget, resolveWorkspace, resumeTarget } =
  await library('githubTargets');
const {
  belongsTo,
  importProject,
  loadWorkspace,
  newPath,
  projectsFor,
  pullNumber,
  saveWorkspace,
} = await library('githubWorkspace');
const { githubErrors } = await library('errors');

const { fast } = await build(
  `
@derive(json.Json)
struct Space { login: str, source: library.Repo, repo: str, branch: str, base: Option<str>, pull: Option<library.Pull>, project: Option<bool>, published: Option<u32>, interval: u32 }
fn Space.of(w: github.Workspace) -> Space {
    let project: Option<bool> = if w.is_project { .Some(true) } else { .None }
    Space { login: w.login.clone(), source: w.source.clone(), repo: w.repo.clone(), branch: w.branch.clone(), base: w.base.clone(), pull: w.pull.clone(), project, published: w.published, interval: w.interval }
}
fn Space.open(s: Space) -> github.Workspace {
    github.Workspace { login: s.login.clone(), source: s.source.clone(), repo: s.repo.clone(), branch: s.branch.clone(), base: s.base.clone(), pull: s.pull.clone(), is_project: s.project == .Some(true), published: s.published, interval: s.interval }
}
fn shown(w: github.Workspace) -> json.Value { Space.to_json(Space.of(w)) }

@derive(json.Json)
struct Step {
    action: str
    login: str = ""
    source: Option<library.Repo>
    kind: str = ""
    branch: str = ""
    interval: u32 = 0
    text: str = ""
    path: str = ""
    space: Option<Space>
    target: Option<library.GitHubTarget>
    doc: Option<json.Value>
    docs: Vec<json.Value> = []
    /// Who the page thinks is signed in.
    page_login: Option<str>
    edits: Vec<Changed> = []
    files: Option<Vec<str>>
    automatic: bool = false
}
@derive(json.Json)
struct Changed { id: str, path: str, original: Option<str>, text: str }

pub fn new_path(text: str) -> str { try { github.new_path(text)? } catch { f => "!\${f.text()}" } }
pub fn pull_number(repo: str, text: str) -> str { try { "\${github.pull_number(repo, text)?}" } catch { f => "!\${f.text()}" } }
/// Whether a document belongs to a workspace, both as JSON.
pub fn covers(space: str, document: str) -> bool {
    let w = json.try_decode<Space>(space) ?? return false
    w.open().covers(read(json.parse(document) ?? return false))
}
/// What is read of a setting, as the workspace of an account or as its list of repositories.
pub fn saved(login: str, text: str, is_list: bool) -> str {
    provide { host.Settings.Brief } {
        let _ = try host.Settings.set(if is_list { "github-$login/projects" } else { "github-$login" }, text)
        if is_list { json.list([shown(w) for w in github.saved_projects(login)]).write() } else if github.saved_workspace(login) is .Some(w) { shown(w).write() } else { "null" }
    }
}
fn read(v: json.Value) -> library.Document { library.read_document(v) ?? library.Document { id: "", content: library.blank_page(), created_at: 0.0, updated_at: 0.0 } }

/// Does what \`next\` says, and tells it each time what came of it.
pub fn play(next: fn(move str) -> str, reply: js.Fn<fn(str) -> str>, keep: js.Fn<fn(str, str) -> ()>) {
    provide { Served(reply), Kept(keep), host.Secrets.Brief, host.Browser.Told({ move _page => host.Visit { id: 0, path: "", query: "" } }), github.Session.Of(github.APP), github.Trees.Brief, At, js.Random } {
        let last = ""
        while true {
            let step = next(last.clone())
            if step.is_empty() { break }
            last = try { act(json.decode<Step>(step)?)?.write() } catch {
                json.Bad { at, wanted } => json.text("a step has no $wanted at $at").write()
                f => json.text("!\${f.text()}").write()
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
/// Settings that the test hears of.
priv layer Kept(keep: js.Fn<fn(str, str) -> ()>): host.Settings {
    let kept: std.sync.Mutex<Map<str, str>> = std.sync.Mutex.new(Map.new<str, str>())
    fn get(name: str) -> Option<str> { std.sync.Mutex.with(kept, |mut m: Map<str, str>| -> Option<str> { m.get_cloned(name) }) }
    fn set(name: str, text: str) {
        std.sync.Mutex.with(kept, |mut m: Map<str, str>| -> () { m.insert(name.clone(), text.clone()) })
        keep.call2(name, text)
    }
    fn remove(name: str) { std.sync.Mutex.with(kept, |mut m: Map<str, str>| -> () { let _ = m.remove(name) }) }
}
@derive(json.Json)
struct Asked { method: str, url: str, headers: Vec<Vec<str>>, body: str, redirect: str }
@derive(json.Json)
struct Answer { status: u32, headers: Vec<Vec<str>>, body: str, mark: bool, exact: bool }
/// The server of the test.
priv layer Served(reply: js.Fn<fn(str) -> str>): host.Net {
    fn send(move r: host.Request) -> host.Response fails { host.NoAnswer } {
        let asked = Asked { method: "\${r.method}".replace("Method.", "").upper(), url: r.url, headers: [[a.clone(), b.clone()] for (a, b) in r.headers], body: r.body, redirect: if r.redirects == .Refuse { "error" } else { "follow" } }
        let answer = reply.call1(json.encode(asked))
        if answer.is_empty() { fail .Unreachable { detail: "gone" } }
        let got = json.try_decode<Answer>(answer) ?? fail .Late
        host.Response { status: got.status, headers: [(pair[0].clone(), pair[1].clone()) for pair in got.headers], body: got.body, has_mark: got.mark, is_utf8: got.exact }
    }
}
fn act(move s: Step) -> json.Value needs { host.Net, host.Browser, host.Secrets, host.Settings, github.Session, github.Trees, std.sys.Clock, std.sys.Random } fails { github.Failure } {
    let nothing = json.list([])
    let w = if s.space is .Some(own) { own.open() } else { github.Workspace { login: "", source: library.Repo { name: "", branch: "", private: false }, repo: "", branch: "" } }
    match s.action {
        "start" => { let _ = github.start()?; nothing }
        "poll" => if github.poll()? is .Some(login) { json.text(login) } else { nothing }
        "disconnect" => { github.disconnect()?; nothing }
        "choose" => shown(github.resolve(s.login, s.source ?? w.source, if s.kind == "pull" { .Pull(s.text) } else if s.kind == "new" { .New { branch: s.branch, interval: s.interval } } else { .Existing { branch: s.branch, interval: s.interval } })?)
        "look up" => match github.look_up(s.login, s.text)? {
            .Repo(r) => library.Repo.to_json(r)
            .Pull(own) => shown(own)
        }
        "resume" => if s.target is .Some(t) { shown(github.resume(s.login, t)?) } else { nothing }
        "save" => { github.save_workspace(w)?; nothing }
        "import" => if s.source is .Some(r) { shown(github.import_project(s.login, r, github.saved_projects(s.login), s.branch)) } else { nothing }
        "files" => json.list([json.text(path) for path in github.project_files(w)?])
        "file" => library.Document.to_json(github.open_project_file(w, s.path)?)
        "attach" => library.Document.to_json(w.attach(read(s.doc ?? nothing), s.path)?)
        "push" => {
            let edits = [github.Edit { id: e.id, path: e.path, original: e.original, text: e.text, content: json.null() } for e in move s.edits]
            json.text(github.push_edits(w, edits, s.text, s.automatic)?)
        }
        "open" => {
            let .Some(l) = github.link(s.text) else { return nothing }
            let entries = [library.Entry.of(read(v)) for v in s.docs]
            if github.opened_before(entries, l.url) is .Some(id) { json.text(id) } else { library.Document.to_json(github.open_link(l, s.page_login is .Some)?) }
        }
        _ => {
            let d = read(s.doc ?? nothing)
            let entries = [library.Entry.of(read(v)) for v in s.docs]
            let .Some(t) = github.Trail.of(d, s.text, entries, s.page_login is .Some) else { return nothing }
            if d.github_target is .Some(target) && w.is_project && s.page_login == .Some(w.login.clone()) && w.covers(d) {
                t.project = .Some(github.Imported { workspace: w.clone(), path: target.path.clone(), files: s.files, drafts: w.drafts(entries) })
            }
            match t.open()? {
                .Known(id) => json.text(id)
                .New(found) => library.Document.to_json(found)
                .Live | .Ask(_) => nothing
            }
        }
    }
}`,
  ['github'],
  { onlyFast: true }
);
console.log(`seed ${seed}`);

/** What a function gives, or the text of what it throws. */
const attempt = (f) => {
  try {
    return String(f());
  } catch (error) {
    return '!' + error.message;
  }
};
const plain = (value) => JSON.parse(JSON.stringify(value ?? null));

test('paths and pull requests are read as the original reads them', () => {
  const r = random(seed);
  const parts = [
    'docs',
    'a b',
    '',
    '.',
    '..',
    '.git',
    '.GIT',
    'x.md',
    'x.MDX',
    'x.markdown',
    'x.txt',
    'v1.2',
    'ü',
    'a\\b',
    'a\u0085',
    ' ',
    'README',
    '.md',
    'x'.repeat(4090),
  ];
  for (let i = 0; i < 20000; i++) {
    const text =
      r.pick(['', '', ' ', '/']) +
      r.some(parts, 4).join('/') +
      r.pick(['', '', '\n', '/', '.md']);
    assert.equal(
      fast.newPath(text),
      attempt(() => newPath(text)),
      JSON.stringify(text)
    );
  }
  const starts = [
    'https://github.com/',
    'HTTPS://GitHub.com/',
    'http://github.com/',
    'github.com/',
    '',
    '#',
    '##',
  ];
  const places = [
    'example/writing/pull/',
    'Example/WRITING/PULL/',
    'other/writing/pull/',
    'example/writing/pulls/',
    'example/writing/',
    'example/writing',
    '',
  ];
  const ends = [
    '',
    '/',
    '/files',
    '/FILES/',
    '/files#diff-a',
    '?w=1',
    '#a\nb',
    '#a\u2028',
    '/commits',
    'x',
    ' ',
    '/files/x',
    '//',
  ];
  for (let i = 0; i < 20000; i++) {
    const text =
      r.pick(starts) +
      r.pick(places) +
      r.pick(['57', '0', '057', '', '-2', '5.0', '4294967295', '\u0665']) +
      r.pick(ends);
    assert.equal(
      fast.pullNumber('example/writing', text),
      attempt(() => pullNumber('example/writing', text)),
      JSON.stringify(text)
    );
  }
});

test('only a sound setting is read, and only for its account', () => {
  const r = random(seed + 1);
  const login = 'a-writer';
  const own = login + '/gt-page/123abc';
  const source = { name: 'example/writing', branch: 'main', private: true };
  const good = [
    {
      login,
      source,
      repo: source.name,
      branch: own,
      base: 'main',
      interval: 5,
    },
    { login, source, repo: source.name, branch: 'main', interval: 15 },
    {
      login,
      source,
      repo: 'fork/writing',
      branch: 'edits',
      pull: { repo: source.name, number: 4, title: 'A' },
      interval: 0,
    },
    {
      login,
      source,
      repo: source.name,
      branch: own,
      base: 'main',
      interval: 0,
      project: true,
    },
    {
      login,
      source,
      repo: source.name,
      branch: own,
      interval: 0,
      project: true,
      published: 7,
    },
  ];
  const odd = [
    null,
    0,
    1,
    2,
    5,
    -1,
    1.5,
    '',
    'x',
    'a/b',
    '../x',
    'a/..',
    'a/b/c',
    own,
    'main',
    true,
    false,
    [],
    {},
    login,
    source.name,
  ];
  /** Puts something else in one place, or leaves it out. */
  const twist = (value) => {
    const key = r.pick(Object.keys(value));
    const inner = value[key];
    if (
      inner &&
      typeof inner === 'object' &&
      !Array.isArray(inner) &&
      Object.keys(inner).length &&
      r.chance(0.7)
    )
      return { ...value, [key]: twist(inner) };
    const { [key]: _, ...rest } = value;
    return r.chance(0.3) ? rest : { ...value, [key]: r.pick(odd) };
  };
  const kept = new Map();
  globalThis.localStorage = { getItem: (name) => kept.get(name) ?? null };
  let sound = 0;
  for (let i = 0; i < 30000; i++) {
    let value = r.pick(good);
    for (let n = r.below(4); n > 0; n--)
      value = twist({ ...r.pick([value, { ...r.pick(good), ...value }]) });
    if (r.chance(0.1))
      value = {
        ...value,
        [r.pick(['project', 'published', 'pull', 'base'])]: r.pick(odd),
      };
    const text = r.chance(0.99)
      ? JSON.stringify(value)
      : r.pick(['', '{', 'null', '[]', '7', '"x"']);
    kept.set('gt-page-github-' + login, text);
    const wanted = plain(loadWorkspace(login));
    if (wanted) sound++;
    assert.deepEqual(JSON.parse(fast.saved(login, text, false)), wanted, text);
    const list = r.chance(0.9)
      ? JSON.stringify([value, r.pick(good), twist(r.pick(good))])
      : text;
    kept.set('gt-page-github-' + login + '/projects', list);
    assert.deepEqual(
      JSON.parse(fast.saved(login, list, true)),
      plain(projectsFor(login)),
      list
    );
    // The same parts say what a draft belongs to.
    const { interval: _, ...binding } = r.pick(good);
    const target = { ...binding, path: r.pick(['a.md', 'b.mdx', 'c.txt']) };
    if (r.chance(0.3))
      target[r.pick(['login', 'repo', 'branch'])] = 'other/one';
    if (target.pull && r.chance(0.3))
      target.pull = { ...target.pull, number: 5 };
    const doc = {
      id: '1',
      title: '',
      content: { type: 'doc', content: [{ type: 'paragraph' }] },
      createdAt: 0,
      updatedAt: 0,
      formatVersion: 4,
      githubTarget: target,
    };
    const space = r.pick(good);
    assert.equal(
      fast.covers(JSON.stringify(space), JSON.stringify(doc)),
      belongsTo(doc, space)
    );
  }
  delete globalThis.localStorage;
  assert.ok(sound > 5000 && sound < 25000, `${sound} of 30000 were sound`);
});

/** Documents without what differs each time. */
const settled = (result) => {
  if (!result?.content) return result;
  const { id, createdAt, updatedAt, ...rest } = result;
  return rest;
};

/** A person who does things in an order that a seed decides, and remembers what came of it. */
class Person {
  now = 1_700_000_000_000;
  log = [];
  /** What they chose, opened and listed so far. */
  spaces = [];
  docs = [];
  files = undefined;
  kept = new Map();
  constructor(number, steps, options) {
    this.r = random(number);
    this.server = new Server(random(number + 1), options);
    this.left = steps;
  }
  next = (last) => {
    if (last) this.hear(JSON.parse(last));
    if (!this.left--) return '';
    this.now += this.r.pick([0, 1000, 5000, 10000, 60000, 400000]);
    if (this.r.chance(0.1)) this.server.interfere();
    this.step = { ...this.choose(), pageLogin: this.login };
    return JSON.stringify(this.step);
  };
  hear(result) {
    const requests = this.server.requests.splice(0);
    this.log.push({
      step: this.step.action,
      result: settled(result),
      requests,
      kept: Object.fromEntries(
        [...this.kept].map(([name, text]) => [name, JSON.parse(text)])
      ),
    });
    const { action } = this.step;
    if (action === 'poll' && typeof result === 'string' && result[0] !== '!') {
      this.signedIn = true;
      this.login = result;
    }
    if (
      action === 'disconnect' ||
      /disconnected|couldn’t verify your sign-in/.test(result)
    )
      this.signedIn = false;
    if (action === 'disconnect' && typeof result !== 'string')
      this.login = undefined;
    if (result?.interval !== undefined) this.spaces.push(result);
    if (action === 'save' && result[0] !== '!') this.space = this.step.space;
    // The next steps have to be the same for both, whatever each of them called its documents.
    if (result?.content)
      this.docs.push({
        ...result,
        id: 'd' + this.docs.length,
        content: {
          type: 'doc',
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'a' }] },
          ],
        },
      });
    if (action === 'files' && Array.isArray(result)) this.files = result;
  }
  choose() {
    const { r, server } = this;
    if (!this.signedIn && r.chance(0.9))
      return { action: r.pick(['start', 'poll', 'poll', 'poll']) };
    const known = r.pick(server.repos);
    const source = server.info(known);
    const own = {
      name: source.full_name,
      branch: source.default_branch,
      private: source.private,
    };
    const login = r.chance(0.95) ? server.login : 'other';
    const branch = r.chance(0.5)
      ? login + '/gt-page/' + r.pick(['123abc', '456def', '789', 'A'])
      : r.pick(['main', known.branch, 'work/edits', 'ü#%', 'none', '../x']);
    const space =
      this.spaces.length && r.chance(0.97)
        ? r.pick(
            [this.space, this.spaces.at(-1), r.pick(this.spaces)].filter(
              Boolean
            )
          )
        : undefined;
    const interval = r.pick([0, 1, 5, 15]);
    const path = r.chance(0.9)
      ? r.pick(paths)
      : r.pick(['../x.md', 'none.md', '/a.md']);
    const site = r.pick([
      'https://github.com/',
      'https://github.com/',
      'HTTPS://GitHub.com/',
      '',
    ]);
    const number = r.pick(['1', '2', '3', '9', '0']);
    const links = [
      './x.md',
      'README',
      '/docs/Price #1',
      '../README.md#a',
      'docs/UPPER',
      'none',
      '../../..',
      "it's%20(1)",
      'x?a=1',
    ];
    const choices = [
      'choose',
      'choose',
      'choose',
      'look up',
      'import',
      'import',
      'open',
      'open',
      'disconnect',
    ];
    if (space)
      choices.push(
        'save',
        'save',
        'save',
        'files',
        'file',
        'file',
        'file',
        'file',
        'attach',
        'push',
        'push',
        'push',
        'push',
        'push'
      );
    const doc = this.docs.length ? r.pick(this.docs) : undefined;
    const target = doc?.githubTarget ?? (space && { ...space, path });
    if (doc) choices.push('follow', 'follow', 'follow', 'follow');
    if (target) choices.push('resume', 'resume');
    const action = r.pick(
      choices.filter((name) => name !== 'disconnect' || r.chance(0.2))
    );
    switch (action) {
      case 'choose':
        return {
          action,
          login,
          source: own,
          kind: r.pick(['new', 'existing', 'pull']),
          branch,
          interval,
          text: r.pick(['', '#', site + own.name + '/pull/']) + number,
        };
      case 'look up':
        return {
          action,
          login,
          text:
            site +
            r.pick([
              own.name,
              own.name.toUpperCase(),
              'nobody/none',
              'a/..',
              'x',
            ]) +
            r.pick([
              '',
              '',
              '/',
              '/pull/' + number,
              '/pull/' + number + '/files',
              '/tree/main',
              '?tab=readme',
            ]),
        };
      case 'import':
        return {
          action,
          login,
          source: r.chance(0.9) ? own : { ...own, branch: 'trunk' },
          branch:
            login +
            '/gt-page/' +
            r.pick(['aaaaaaaaaaaa', 'bbbbbbbbbbbb', 'cccccccccccc']),
        };
      case 'resume':
        return { action, login, target };
      case 'save':
        return {
          action,
          space: r.chance(0.9)
            ? space
            : {
                ...space,
                ...r.pick([
                  { interval: 3 },
                  { base: 'x' },
                  { branch: 'main' },
                  { published: 3, base: undefined },
                ]),
              },
        };
      case 'files':
        return { action, space };
      case 'file':
        return { action, space, path };
      case 'attach':
        return {
          action,
          space,
          path,
          doc: doc ?? {
            id: '1',
            title: 'a',
            formatVersion: 4,
            createdAt: 0,
            updatedAt: 0,
            content: { type: 'doc', content: [{ type: 'paragraph' }] },
          },
        };
      case 'push': {
        // Mostly what someone opened before, and for a workspace that has some of it.
        const belonging = (own) =>
          this.docs.filter(
            ({ githubTarget }) =>
              githubTarget && belongsTo({ githubTarget }, own)
          );
        const own =
          this.spaces.findLast(
            (one) => belonging(one).length && r.chance(0.5)
          ) ?? space;
        const edits = new Map();
        for (const { githubTarget, githubSource } of r.some(belonging(own), 3))
          edits.set(githubTarget.path, {
            id: 'x',
            path: githubTarget.path,
            original: githubSource,
            text: githubSource + r.pick(['', 'Edited\n', 'Edited\n']),
          });
        if (!edits.size || r.chance(0.2))
          for (const path of r.some(paths, 2))
            edits.set(path, {
              id: 'y',
              path,
              ...(r.chance(0.8) && { original: r.pick(contents) }),
              text: r.pick(contents) + r.pick(['', 'more\n']),
            });
        return {
          action,
          space: own,
          edits: [...edits.values()],
          text: r.pick(['Edit', 'Edit', ' Edit ', '']),
          automatic: r.chance(0.2),
        };
      }
      case 'open':
        return {
          action,
          text:
            r
              .pick([
                'https://github.com/',
                'https://raw.githubusercontent.com/',
              ])
              .replace(/com\/$/, 'com/') +
            own.name +
            '/blob/' +
            encodeURI(r.pick([known.branch, 'work/edits', 'none'])) +
            '/' +
            path.split('/').map(encodeURIComponent).join('/'),
          docs: this.docs,
        };
      case 'follow':
        return {
          action,
          text: r.pick(links),
          doc,
          docs: this.docs,
          ...(space && { space }),
          ...(this.files && r.chance(0.7) && { files: this.files }),
        };
      default:
        return { action };
    }
  }
}

/** Does a step as the original does it. */
async function act(step, integration) {
  const { action, space, login, source, text, doc } = step;
  const { signal } = new AbortController();
  const request = githubRequest;
  const unwrap = (result) =>
    result.kind === 'resume' ? result.id : result.doc;
  switch (action) {
    case 'start':
    case 'disconnect':
      await request({ action });
      if (action === 'disconnect') integration.setLogin(undefined);
      return [];
    case 'poll': {
      const { login } = await request({ action });
      if (login) integration.setLogin(login);
      return login ?? [];
    }
    case 'choose':
      return resolveWorkspace(
        login,
        source,
        step.kind === 'pull'
          ? { kind: 'pull', value: text }
          : { kind: step.kind, branch: step.branch, interval: step.interval }
      );
    case 'look up':
      return lookupTarget(login, text);
    case 'resume':
      return resumeTarget(login, step.target);
    case 'save':
      saveWorkspace(space);
      return [];
    case 'import':
      crypto.randomUUID = () => step.branch.slice(-12);
      try {
        return importProject(login, source);
      } finally {
        delete crypto.randomUUID;
      }
    case 'files':
      return projectFiles(space, signal);
    case 'file':
      return unwrap(await projectFile(space, [], step.path, signal));
    case 'attach':
      return attachTarget(doc, space, step.path);
    case 'push':
      return pushEdits(space, step.edits, text, step.automatic, signal);
    default: {
      integration.setProject(space, step.files);
      const link =
        action === 'open'
          ? integration.resolve(text)
          : integration.follow(doc, text);
      return link ? unwrap(await link.open({ drafts: step.docs, signal })) : [];
    }
  }
}

/** Plays a session with one of the versions, and says all that happened. */
async function play(number, steps, options, run) {
  const person = new Person(number, steps, options);
  const { now } = Date;
  Date.now = () => person.now;
  try {
    await run(person);
  } finally {
    Date.now = now;
  }
  return person.log;
}
/** The original breaks off where GitHub says `null` in place of a list, which it never does. Ours says that nothing came. */
const problem = (error) =>
  '!' + (error instanceof TypeError ? githubErrors.unavailable : error.message);
const original = (person) =>
  inApp(person.server, async (kept) => {
    const integration = createGitHubIntegration();
    for (let last = '', step; (step = person.next(last)); ) {
      const result = await act(JSON.parse(step), integration).catch(problem);
      for (const [name, text] of kept)
        person.kept.set(name.replace('gt-page-', ''), text);
      last = JSON.stringify(result);
    }
  });
const ours = ({ next, server, kept }) =>
  fast.play(next, server.reply, (name, text) => kept.set(name, text));

test('whole sessions go as they do in the original', async () => {
  const seen = {};
  for (let round = 0; round < 120; round++) {
    const options = [{}, { calm: 1 }, { calm: 1 }, { calm: 0.97 }][round % 4];
    const run = (version) => play(seed + round * 7, 80, options, version);
    const wanted = await run(original);
    for (const { step, result } of wanted) {
      const kind = `${step}: ${typeof result === 'string' && result[0] === '!' ? result.slice(1, 60) : 'ok'}`;
      seen[kind] = (seen[kind] ?? 0) + 1;
    }
    const got = await run(ours);
    for (const [i, one] of wanted.entries())
      assert.deepEqual(got[i], one, `seed ${seed}, round ${round}, step ${i}`);
  }
  if (process.env.SHOW)
    console.log(Object.fromEntries(Object.entries(seen).sort()));
});

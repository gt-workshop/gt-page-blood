// A made-up GitHub, whose repositories and moods a seed decides. It answers as the real one does, and now and then it
// fails, lies or loses an answer.
import { isUtf8 } from 'node:buffer';
import { createHash } from 'node:crypto';

const sha = (data) => createHash('sha1').update(data).digest('hex');
const json = (data, status = 200, headers = {}) => ({ status, headers, data });

const names = [
  'README.md',
  'docs/Price #1.md',
  'docs/Ünï/ß.mdx',
  'docs/a b/c%2F.markdown',
  'notes.txt',
  'docs/UPPER.MD',
  'docs/deep/er/x.md',
  'index.mdx',
  'src/main.ts',
  'docs.md/inner.md',
  "it's (1).md",
];
const texts = [
  '# Hello\n',
  '\uFEFF# Notes\r\n',
  '',
  'Ένα δύο\n',
  '👩‍👩‍👧 **bold**\n',
  'x'.repeat(500),
];
const raw = [
  Buffer.from([0]),
  Buffer.from([0xff, 0xfe]),
  Buffer.alloc(1048577, 97),
];

/** One repository: Git's objects by name, and what points to them. */
class Repo {
  constructor(name, r) {
    this.name = name;
    this.branch = r.pick(['main', 'master', 'release/1.0']);
    this.private = r.chance(0.5);
    this.objects = new Map();
    this.branches = new Map();
    this.pulls = [];
    const files = new Map();
    for (const path of names)
      if (r.chance(0.7))
        files.set(
          path,
          this.blob(r.chance(0.1) ? r.pick(raw) : r.pick(texts), r)
        );
    for (const path of ['link.md', 'docs/module.md'])
      if (r.chance(0.3))
        files.set(path, {
          mode: r.pick(['120000', '160000']),
          type: 'blob',
          sha: sha(path),
        });
    const first = this.commit(this.tree(files), []);
    for (const branch of [
      this.branch,
      'work/edits',
      'work',
      'ü#%',
      ...r.some(['a', 'b', 'c/d'], 3),
    ])
      this.branches.set(branch, first);
  }
  put(value) {
    const name = sha(JSON.stringify(value));
    this.objects.set(name, value);
    return name;
  }
  blob(data, r) {
    const bytes = Buffer.from(data);
    return {
      mode: r?.chance(0.2) ? '100755' : '100644',
      type: 'blob',
      sha: this.put({ text: bytes.toString('base64') }),
    };
  }
  commit(tree, parents, message = 'First') {
    return this.put({ tree, parents, message });
  }
  /** The tree of these files, and the trees in it. */
  tree(files) {
    const inside = new Map();
    const entries = [];
    for (const [path, entry] of files) {
      const slash = path.indexOf('/');
      if (slash < 0) entries.push({ path, ...entry });
      else {
        const folder = path.slice(0, slash);
        if (!inside.has(folder)) inside.set(folder, new Map());
        inside.get(folder).set(path.slice(slash + 1), entry);
      }
    }
    for (const [path, within] of inside)
      entries.push({
        path,
        mode: '040000',
        type: 'tree',
        sha: this.tree(within),
      });
    return this.put({ entries });
  }
  entries(tree, deep, prefix = '') {
    return this.objects.get(tree).entries.flatMap((entry) => {
      const own = { ...entry, path: prefix + entry.path };
      return deep && entry.type === 'tree'
        ? [own, ...this.entries(entry.sha, true, own.path + '/')]
        : [own];
    });
  }
  files(branch) {
    const { tree } = this.objects.get(this.branches.get(branch));
    return new Map(
      this.entries(tree, true)
        .filter(({ type }) => type !== 'tree')
        .map(({ path, ...entry }) => [path, entry])
    );
  }
  /** Changes files of a branch in a new commit. */
  change(branch, changes, message) {
    const files = this.files(branch);
    for (const [path, entry] of changes) files.set(path, entry);
    const commit = this.commit(
      this.tree(files),
      [this.branches.get(branch)],
      message
    );
    this.branches.set(branch, commit);
    return commit;
  }
}

/** GitHub with some repositories. `calm` is how likely an answer is what it should be. */
export class Server {
  login = 'test-writer';
  token = 'a-token-that-nobody-may-see';
  requests = [];
  constructor(r, { calm = 0.94, most = 1e9, enters = 0.5 } = {}) {
    this.r = r;
    this.calm = calm;
    /** How likely somebody has entered the code whenever the app asks. */
    this.enters = enters;
    /** More entries than this are too many for one tree. */
    this.most = most;
    this.repos = [
      'example/manual',
      'org-x/Big_one',
      'test-writer/notes',
      'fork/manual',
    ].map((name) => new Repo(name, r));
    for (const repo of this.repos)
      for (let number = 1; number < 4; number++)
        repo.pulls.push({
          number,
          title: 'Change ' + number,
          state: r.chance(0.8) ? 'open' : 'closed',
          head: {
            ref: 'work/edits',
            repo: r.chance(0.9) ? { full_name: 'fork/manual' } : null,
          },
          base: { ref: repo.branch, repo: { full_name: repo.name } },
          changed_files: r.pick([3, 100, 102, 3001]),
        });
  }
  /** What the server answers, or nothing when the answer gets lost. Anything else than JSON is a text. */
  ask(request) {
    this.requests.push(request);
    if (this.r.chance(this.calm)) return this.answer(request);
    const mood = this.r.below(6);
    // The server did what it was asked, or didn't hear of it.
    if (mood === 0) this.answer(request);
    if (mood < 2) return;
    if (mood === 2) return { status: 200, headers: {}, text: '<html>' };
    if (mood === 3)
      return json(
        { message: 'No' },
        this.r.pick([401, 403, 404, 409, 413, 422, 429, 451, 500, 502]),
        this.r.pick([
          {},
          {},
          { 'retry-after': '60' },
          { 'x-ratelimit-remaining': '0' },
          { 'x-ratelimit-remaining': '5' },
        ])
      );
    const answer = this.answer(request);
    return answer.status < 300
      ? { ...answer, data: this.twist(answer.data) }
      : answer;
  }
  /** The same for the original, which calls `fetch`. */
  fetch = async (url, init) => {
    const request = new Request(url, init);
    const { method, redirect } = request;
    const headers = Object.fromEntries(request.headers);
    const body = await request.text();
    const asked = { method, url, headers, body, redirect };
    const answer = this.ask(asked);
    await this.pause(asked, init?.signal);
    if (!answer) throw new TypeError('fetch failed');
    return new Response(
      answer.bytes ?? answer.text ?? JSON.stringify(answer.data),
      answer
    );
  };
  /** What an answer waits for on its way, which is nothing here. */
  pause() {}
  /** And for ours, where a request and its answer are JSON. */
  reply = (asked) => {
    const request = JSON.parse(asked);
    const names = Object.fromEntries(
      request.headers.map(([name, value]) => [name.toLowerCase(), value]).sort()
    );
    const answer = this.ask({ ...request, headers: names });
    if (!answer) return '';
    const { status, headers, text, bytes, data } = answer;
    const body = bytes
      ? new TextDecoder().decode(bytes)
      : (text ?? JSON.stringify(data));
    const mark = !!bytes?.subarray(0, 3).equals(Buffer.from('\uFEFF'));
    return JSON.stringify({
      status,
      headers: Object.entries(headers),
      body,
      mark,
      exact: !bytes || isUtf8(bytes),
    });
  };
  /** The same answer with something wrong in it. */
  twist(data) {
    const { r } = this;
    if (data === null || typeof data !== 'object' || r.chance(0.1))
      return r.pick([
        null,
        'x',
        7,
        -1,
        1.5,
        true,
        [],
        {},
        '../x',
        'a'.repeat(40),
      ]);
    const keys = Object.keys(data);
    if (!keys.length) return [data];
    const key = r.pick(keys);
    const out = Array.isArray(data) ? [...data] : { ...data };
    if (!Array.isArray(data) && r.chance(0.3)) delete out[key];
    else out[key] = this.twist(data[key]);
    return out;
  }
  answer({ method, url, headers, body }) {
    const { origin, pathname, searchParams } = new URL(url);
    if (origin === 'https://github.com')
      return this.sign(pathname, new URLSearchParams(body));
    const parts = pathname.slice(1).split('/').map(decodeURIComponent);
    if (origin === 'https://raw.githubusercontent.com') return this.raw(parts);
    if (origin !== 'https://api.github.com')
      throw new Error('Nobody is at ' + url);
    if (!headers.authorization && !this.open(parts[1] + '/' + parts[2]))
      return json({}, 404);
    if (
      headers.authorization &&
      headers.authorization !== 'Bearer ' + this.token
    )
      return json({}, 401);
    const page = Number(searchParams.get('page') ?? 1);
    const paged = (list) => json(list.slice((page - 1) * 100, page * 100));
    if (pathname === '/user')
      return json({ login: this.login, email: 'private@example.org' });
    if (pathname === '/user/repos')
      return paged([
        ...this.repos.map((repo) => this.info(repo)),
        ...Array.from({ length: 130 }, (_, i) => ({
          full_name: 'org/r' + i,
          default_branch: 'main',
          private: false,
        })),
      ]);
    const repo = this.repos.find(
      ({ name }) =>
        name.toLowerCase() === (parts[1] + '/' + parts[2]).toLowerCase()
    );
    if (parts[0] !== 'repos' || !repo) return json({}, 404);
    const rest = parts.slice(3);
    const data = body && JSON.parse(body);
    if (!rest.length) return json(this.info(repo));
    if (rest[0] === 'branches')
      return paged(
        [
          ...repo.branches.keys(),
          'bad..name',
          ...Array.from({ length: 120 }, (_, i) => 'b' + i),
        ].map((name) => ({ name }))
      );
    if (rest[0] === 'contents')
      return this.contents(
        repo,
        method,
        rest.slice(1).join('/'),
        searchParams.get('ref'),
        data
      );
    if (rest[0] === 'pulls')
      return this.pull(repo, method, rest.slice(1), searchParams, data, paged);
    return this.git(repo, method, rest.slice(1), searchParams, data);
  }
  /** A repository that everybody can see. */
  open = (name) =>
    this.repos.find(
      (repo) => !repo.private && repo.name.toLowerCase() === name.toLowerCase()
    );
  /** The text of a public file, where Git finds out which part of the address is the branch. */
  raw([owner, name, ...rest]) {
    const repo = this.open(owner + '/' + name);
    for (let i = 1; repo && i < rest.length; i++) {
      const branch = rest.slice(0, i).join('/');
      const file =
        repo.branches.has(branch) &&
        repo.files(branch).get(rest.slice(i).join('/'));
      const text = file && repo.objects.get(file.sha)?.text;
      if (text !== undefined && file)
        return {
          status: 200,
          headers: { 'content-type': 'text/plain; charset=utf-8' },
          bytes: Buffer.from(text, 'base64'),
        };
    }
    return json('404: Not Found', 404);
  }
  sign(path, fields) {
    if (!fields.get('client_id'))
      return json({ error: 'incorrect_client_credentials' });
    if (path === '/login/device/code')
      return json({
        device_code: 'device',
        user_code: 'ABCD-1234',
        verification_uri: 'https://github.com/login/device',
        expires_in: 900,
        interval: 5,
      });
    if (this.r.chance(this.enters)) return json({ access_token: this.token });
    return json({
      error: this.r.pick([
        'authorization_pending',
        'authorization_pending',
        'slow_down',
        'access_denied',
        'expired_token',
        'device_flow_disabled',
        'other',
      ]),
    });
  }
  info = ({ name, branch, private: hidden }) => ({
    full_name: name,
    default_branch: branch,
    private: hidden,
  });
  contents(repo, method, path, ref, data) {
    const branch = data ? data.branch : ref;
    if (!repo.branches.has(branch)) return json({}, 404);
    const old = repo.files(branch).get(path);
    if (method === 'PUT') {
      if (old?.sha !== data.sha) return json({}, 409);
      const entry = {
        ...old,
        sha: repo.blob(Buffer.from(data.content, 'base64')).sha,
      };
      const commit = repo.change(branch, [[path, entry]], data.message);
      return json({ content: { sha: entry.sha }, commit: { sha: commit } });
    }
    if (!old) return json({}, 404);
    const text = repo.objects.get(old.sha)?.text;
    if (text === undefined)
      return json({
        type: 'symlink',
        path,
        sha: old.sha,
        size: 3,
        encoding: 'base64',
        content: '',
      });
    const size = Buffer.from(text, 'base64').length;
    return json({
      type: 'file',
      path,
      sha: old.sha,
      size,
      encoding: 'base64',
      content: text.replace(/.{60}/g, '$&\n') + '\n',
    });
  }
  pull(repo, method, [number, files], query, data, paged) {
    if (method === 'POST') {
      if (
        !repo.branches.has(data.head) ||
        repo.pulls.some(
          ({ head, state }) =>
            state === 'open' &&
            head.ref === data.head &&
            head.repo?.full_name === repo.name
        )
      )
        return json({}, 422);
      const side = (ref) => ({ ref, repo: { full_name: repo.name } });
      const made = {
        number: repo.pulls.length + 1,
        title: data.title,
        state: 'open',
        head: side(data.head),
        base: side(data.base),
        changed_files: 1,
      };
      repo.pulls.push(made);
      return json(made, 201);
    }
    if (number === undefined)
      return paged(
        repo.pulls.filter(
          ({ state, head, base }) =>
            state === query.get('state') &&
            `${repo.name.split('/')[0]}:${head.ref}` === query.get('head') &&
            head.repo?.full_name === repo.name &&
            base.ref === query.get('base')
        )
      );
    const found = repo.pulls[number - 1];
    if (!found) return json({}, 404);
    if (!files) return json(found);
    return paged(
      Array.from({ length: found.changed_files }, (_, i) => ({
        status: i % 5 ? 'modified' : 'removed',
        filename:
          i % 7 ? `docs/page ${i}.md` : i % 3 ? `src/${i}.ts` : '../out.md',
      }))
    );
  }
  git(repo, method, [kind, ...rest], query, data) {
    const name = rest.join('/');
    if (method === 'GET' && kind === 'ref') {
      const branch = name.slice('heads/'.length);
      const commit = repo.branches.get(branch);
      return commit
        ? json({
            ref: 'refs/heads/' + branch,
            object: { type: 'commit', sha: commit },
          })
        : json({}, 404);
    }
    if (method === 'GET' && kind === 'commits') {
      const found = repo.objects.get(name);
      return found?.tree
        ? json({ sha: name, tree: { sha: found.tree }, message: found.message })
        : json({}, 404);
    }
    if (method === 'GET' && kind === 'trees') {
      const tree = repo.branches.has(name)
        ? repo.objects.get(repo.branches.get(name)).tree
        : name;
      if (!repo.objects.get(tree)?.entries) return json({}, 404);
      const entries = repo.entries(tree, query.has('recursive'));
      return json({
        sha: tree,
        tree: entries.slice(0, this.most),
        truncated: entries.length > this.most,
      });
    }
    // Nothing can be made of what isn't there, such as a name that an earlier answer got wrong.
    const has = (part, ...shas) =>
      shas.every((sha) => repo.objects.get(sha)?.[part]);
    if (kind === 'trees') {
      if (!has('entries', data.base_tree)) return json({}, 422);
      const files = new Map(
        repo
          .entries(data.base_tree, true)
          .filter(({ type }) => type !== 'tree')
          .map(({ path, ...entry }) => [path, entry])
      );
      for (const { path, mode, content } of data.tree)
        files.set(path, { ...repo.blob(content), mode });
      return json({ sha: repo.tree(files) }, 201);
    }
    if (kind === 'commits') {
      if (!has('entries', data.tree) || !has('tree', ...data.parents))
        return json({}, 422);
      return json(
        { sha: repo.commit(data.tree, data.parents, data.message) },
        201
      );
    }
    const branch =
      method === 'POST'
        ? data.ref.slice('refs/heads/'.length)
        : name.slice('heads/'.length);
    if (
      kind !== 'refs' ||
      (method === 'POST') === repo.branches.has(branch) ||
      !has('tree', data.sha)
    )
      return json({}, 422);
    if (
      method === 'PATCH' &&
      !repo.objects.get(data.sha).parents.includes(repo.branches.get(branch))
    )
      return json({}, 422);
    repo.branches.set(branch, data.sha);
    return json({
      ref: 'refs/heads/' + branch,
      object: { type: 'commit', sha: data.sha },
    });
  }
  /** Someone else pushes a change. */
  interfere() {
    const repo = this.r.pick(this.repos);
    const branch = this.r.pick([...repo.branches.keys()]);
    repo.change(
      branch,
      [[this.r.pick(names), repo.blob(this.r.pick(texts), this.r)]],
      'Theirs'
    );
  }
}
export const paths = names;
export const contents = texts;

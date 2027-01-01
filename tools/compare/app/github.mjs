// GitHub, made up: its sign-in with a code, and as much of its API as the app uses.
//
// A scene says `github: { repos: [repo('ada/manual', { 'README.md': '# Manual' })] }`. Its `play` gets the same GitHub
// as `github`, and can do there what other people do. Errors that have nothing to do with what is in a repository,
// such as a limit of requests, come from a scene's `answer`.
import { Git } from './git.mjs';

const TOKEN = 'test-github-token';
/** Addresses for `hold`, `release` and `answer`. */
export const AT = {
  code: 'https://github.com/login/device/code',
  token: 'https://github.com/login/oauth/access_token',
  api: 'https://api.github.com/*',
  /** A part of the API: AT.in('ada/manual', '/git/trees/'). */
  in: (repo, path = '') =>
    new RegExp(
      `^https://api\\.github\\.com/repos/${RegExp.escape(repo + path)}`
    ),
  repos: 'https://api.github.com/user/repos*',
};

/**
 * A repository with its files: a text or bytes for each path. `branches` are others with what is different there, and
 * nothing for a file that they don't have. `pulls` are `{ number, title, branch, from, state }`, where `from` is the
 * repository of a fork. Git's lists of whole `isLarge` repositories are cut short, as GitHub does it.
 */
export const repo = (
  name,
  files,
  {
    branch = 'main',
    branches = {},
    pulls = [],
    isPublic = false,
    isLarge = false,
  } = {}
) => ({ name, files, branch, branches, pulls, isPublic, isLarge });

const json = (data, status = 200) => ({
  status,
  type: 'application/json; charset=utf-8',
  text: JSON.stringify(data),
});
/** What GitHub says instead of an answer. */
export const refusal = (status, message, headers) => ({
  ...json({ message }, status),
  headers,
});
/** GitHub's answer once an account has asked too often. */
export const LIMIT = refusal(403, 'API rate limit exceeded', {
  'x-ratelimit-remaining': '0',
});

class Refused extends Error {
  constructor(status, message) {
    super(message);
    this.answer = refusal(status, message);
  }
}
const refuse = (status, message) => {
  throw new Refused(status, message);
};
const found = (value) => value ?? refuse(404, 'Not Found');
const paged = (list, query) => {
  const size = Number(query.get('per_page') ?? 30);
  const page = Number(query.get('page') ?? 1);
  return list.slice((page - 1) * size, page * size);
};

/** The questions that the API knows. `:repo` has one slash, `:path` may have any. */
const ROUTES = {
  'GET /user': (hub) => ({ login: hub.login }),
  'GET /user/repos': (hub, { query }) =>
    paged(hub.repos.filter(({ isHidden }) => !isHidden).map(inShort), query),
  'GET /repos/:repo': (_, { repo: one }) => inShort(one),
  'GET /repos/:repo/branches': (_, { repo: { git }, query }) =>
    paged(
      [...git.branches].map(([name, sha]) => ({ name, commit: { sha } })),
      query
    ),
  'GET /repos/:repo/contents/:path': (_, { repo: { git }, path, query }) => {
    const branch = query.get('ref');
    const { sha, content } = found(git.read(branch, path));
    const isLong = content.length > 1024 * 1024;
    return {
      type: 'file',
      path,
      sha,
      size: content.length,
      encoding: isLong ? 'none' : 'base64',
      content: isLong
        ? ''
        : content.toString('base64').replace(/.{60}/g, '$&\n'),
    };
  },
  'PUT /repos/:repo/contents/:path': (_, { repo: { git }, path, body }) => {
    const { branch, content, message, sha } = body;
    if (git.read(branch, path)?.sha !== sha)
      refuse(409, `${path} does not match ${sha}`);
    const bytes = Buffer.from(content, 'base64');
    const commit = git.push(branch, { [path]: bytes }, { message });
    return {
      content: { path, sha: git.read(branch, path).sha },
      commit: { sha: commit, message },
    };
  },
  'GET /repos/:repo/git/ref/heads/:path': (_, { repo: { git }, path }) =>
    reference(git, path),
  'POST /repos/:repo/git/refs': (_, { repo: { git }, body }) => {
    const branch = body.ref.replace('refs/heads/', '');
    if (git.branches.has(branch)) refuse(422, 'Reference already exists');
    git.branches.set(branch, body.sha);
    return reference(git, branch);
  },
  'PATCH /repos/:repo/git/refs/heads/:path': (_, { repo, path, body }) => {
    const { git } = repo;
    if (!git.isAfter(body.sha, found(git.branches.get(path))))
      refuse(422, 'Update is not a fast forward');
    git.branches.set(path, body.sha);
    return reference(git, path);
  },
  'GET /repos/:repo/git/commits/:path': (_, { repo: { git }, path }) => {
    const { sha, tree, message } = found(git.commit(path));
    return { sha, tree: { sha: tree }, message };
  },
  'POST /repos/:repo/git/commits': (_, { repo: { git }, body }) => ({
    sha: git.save(body.tree, body.parents, body.message),
  }),
  'GET /repos/:repo/git/trees/:path': (_, { repo: one, path, query }) => {
    const { git, isLarge } = one;
    const tree = found(git.tree(path));
    const isDeep = query.has('recursive');
    const all = git.list(tree, isDeep).map((entry) => ({
      ...entry,
      mode: entry.mode.padStart(6, '0'),
    }));
    const truncated = isDeep && isLarge;
    return {
      sha: tree.sha,
      tree: truncated ? all.slice(0, 2) : all,
      truncated,
    };
  },
  'POST /repos/:repo/git/trees': (_, { repo: { git }, body }) => ({
    sha: git.change(
      body.base_tree,
      Object.fromEntries(body.tree.map(({ path, ...file }) => [path, file]))
    ),
  }),
  'GET /repos/:repo/pulls': (hub, { repo: one, query }) =>
    one.pulls
      .filter(
        ({ branch, base, state }) =>
          state === query.get('state') &&
          `${one.name.split('/')[0]}:${branch}` === query.get('head') &&
          base === query.get('base')
      )
      .map((pull) => hub.describe(one, pull)),
  'POST /repos/:repo/pulls': (hub, { repo: one, body }) => {
    const { head: branch, base, title, draft } = body;
    if (!one.git.branches.has(branch)) refuse(422, 'Validation Failed');
    const number = Math.max(0, ...one.pulls.map((pull) => pull.number)) + 1;
    const pull = { number, title, branch, base, draft, state: 'open' };
    one.pulls.push(pull);
    return hub.describe(one, pull);
  },
  'GET /repos/:repo/pulls/:number': (hub, { repo: one, number }) =>
    hub.describe(one, found(one.pulls.find((pull) => pull.number === number))),
  'GET /repos/:repo/pulls/:number/files': (hub, question) => {
    const { repo: one, number, query } = question;
    const pull = found(one.pulls.find((each) => each.number === number));
    return paged(hub.changes(one, pull), query);
  },
};
const routes = Object.entries(ROUTES).map(([route, answer]) => {
  const pattern = route
    .replace(':repo', '(?<name>[^/]+/[^/]+)')
    .replace(':number', String.raw`(?<number>\d+)`)
    .replace(':path', '(?<path>.+)');
  return { pattern: new RegExp(`^${pattern}$`), answer };
});

const inShort = ({ name, branch, isPublic }) => ({
  full_name: name,
  default_branch: branch,
  private: !isPublic,
});
const reference = (git, branch) => ({
  ref: `refs/heads/${branch}`,
  object: { type: 'commit', sha: found(git.branches.get(branch)) },
});

/** A repository as GitHub keeps it. */
function keep({ files, branches, pulls, branch, ...more }) {
  const git = new Git();
  git.push(branch, files, { message: 'Begin' });
  for (const [name, changes] of Object.entries(branches))
    git.push(name, changes, { from: branch });
  return {
    ...more,
    branch,
    git,
    pulls: pulls.map((pull) => ({ state: 'open', base: branch, ...pull })),
  };
}

export class GitHub {
  /** What the person said in the browser about the code. */
  #said = 'nothing yet';
  #isOver = false;
  /** What is at each address, for ../outside.mjs. */
  sites = {
    'https://github.com/login/*': (question) => this.#signIn(question),
    [AT.api]: (question) => this.#answer(question),
    'https://raw.githubusercontent.com/*': (question) => this.#raw(question),
  };

  constructor({ login = 'ada', repos = [] }) {
    this.login = login;
    this.repos = repos.map(keep);
  }

  #signIn({ url }) {
    if (url.href === AT.code) {
      this.#said = 'nothing yet';
      return json({
        device_code: 'test-device',
        user_code: 'WXYZ-ABCD',
        verification_uri: 'https://github.com/login/device',
        expires_in: 900,
        interval: 5,
      });
    }
    return json(
      {
        'nothing yet': { error: 'authorization_pending' },
        yes: { access_token: TOKEN, token_type: 'bearer', scope: '' },
        no: { error: 'access_denied' },
      }[this.#said]
    );
  }

  /** The person enters the code in the browser and connects GT Page. */
  allow() {
    this.#said = 'yes';
  }

  /** The person enters the code in the browser, and then cancels. */
  deny() {
    this.#said = 'no';
  }

  /** GitHub doesn't accept the app's token any longer. */
  end() {
    this.#isOver = true;
  }

  #repo(name) {
    const one = this.repos.find(
      (repo) => repo.name.toLowerCase() === name.toLowerCase()
    );
    return found(one);
  }

  /** Somebody else changes files on a branch: a text for each path, and nothing for one that goes away. */
  push(name, branch, files) {
    this.#repo(name).git.push(branch, files);
  }

  /** Somebody else changes a pull request: change('ada/manual', 17, { state: 'closed' }). */
  change(name, number, change) {
    const pull = this.#repo(name).pulls.find((one) => one.number === number);
    Object.assign(pull, change);
  }

  /** Somebody else changes a repository itself: its `name` or `branch`. */
  rename(name, change) {
    Object.assign(this.#repo(name), change);
  }

  /** The files that a pull request changes. */
  changes(one, { base, branch, from }) {
    const before = one.git.files(base);
    const after = this.#repo(from ?? one.name).git.files(branch);
    return [...new Set([...before.keys(), ...after.keys()])]
      .toSorted()
      .filter((path) => before.get(path)?.sha !== after.get(path)?.sha)
      .map((filename) => ({
        filename,
        status: !before.has(filename)
          ? 'added'
          : after.has(filename)
            ? 'modified'
            : 'removed',
      }));
  }

  describe(one, pull) {
    const { number, title, state, branch, base, from, files } = pull;
    return {
      number,
      title,
      state,
      changed_files: files ?? this.changes(one, pull).length,
      head: { ref: branch, repo: { full_name: from ?? one.name } },
      base: { ref: base, repo: { full_name: one.name } },
    };
  }

  #answer({ method, url, headers, body }) {
    const isSignedIn = headers.authorization === `Bearer ${TOKEN}`;
    if (headers.authorization && (this.#isOver || !isSignedIn))
      return refusal(401, 'Bad credentials');
    const question = `${method} ${decodeURIComponent(url.pathname)}`;
    try {
      for (const { pattern, answer } of routes) {
        const { name, number, path } = pattern.exec(question)?.groups ?? {};
        if (!pattern.test(question)) continue;
        const one = name && this.#repo(name);
        if (!isSignedIn && !one?.isPublic) return refusal(404, 'Not Found');
        const asked = {
          repo: one,
          number: Number(number),
          path,
          query: url.searchParams,
          body: body && JSON.parse(body),
        };
        return json(answer(this, asked), method === 'POST' ? 201 : 200);
      }
      return refusal(404, 'Not Found');
    } catch (error) {
      if (error instanceof Refused) return error.answer;
      throw error;
    }
  }

  /** The files of public repositories are there for everyone. */
  #raw({ url }) {
    const [, owner, name, ...rest] = decodeURIComponent(url.pathname).split(
      '/'
    );
    const one = this.repos.find((repo) => repo.name === `${owner}/${name}`);
    for (let i = 1; one?.isPublic && i < rest.length; i++) {
      const branch = rest.slice(0, i).join('/');
      const file = one.git.read(branch, rest.slice(i).join('/'));
      if (file) return { text: file.content.toString() };
    }
    return { status: 404, text: '404: Not Found' };
  }
}

/**
 * What the app remembers of a repository that was chosen before, for a scene's settings:
 * `{ 'github-ada': remembered(manual, { branch: 'review/topic' }) }`. Without a branch it's the repository's own.
 */
export const remembered = ({ name, branch, isPublic }, more) => ({
  login: 'ada',
  source: { name, branch, private: !isPublic },
  repo: name,
  branch,
  interval: 0,
  ...more,
});

/**
 * Begins every scene of a file with the same repositories and with a signed-in account:
 * `const scene = begin(repos, stored)`, and then `scene('name', play, more)`.
 */
export function begin(repos, stored) {
  return (name, play, { github, ...more } = {}) => ({
    name,
    app: {},
    github: { repos, ...github },
    stored,
    ...more,
    async play(person) {
      await connect(person);
      await play(person);
    },
  });
}

/** Signs in with GitHub, whose code the person enters at once. */
export async function connect({ click, wait, github }) {
  await click('button', 'Connect GitHub');
  github.allow();
  await wait(5000);
}

// What works without an account, compared with the original: reading links, finding the page behind one, and whole walks
// through public repositories on the same made-up server.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  githubFile,
  readGitHubFile,
} from '../../../apps/page/src/library/github.ts';
import { createGitHubPages } from '../../../apps/page/src/library/githubTree.ts';
import {
  findPage,
  repositoryPages,
} from '../../../apps/page/src/library/pageLinks.ts';
import { build } from '../../../tools/bloodjs/test/build.mjs';
import { random, seed } from './random.mjs';

const { fast } = await build(
  `
pub fn link(text: str) -> Option<github.Link> { github.link(text) }
pub fn page(paths: Vec<str>, source: str, href: str) -> Option<str> { github.find_page(paths, source, href) }

@derive(json.Json)
struct Step { url: str = "", raw: str = "", name: str = "", href: Option<str> = .None, last: bool = false }
@derive(json.Json)
struct Asked { method: str, url: str, headers: Vec<Vec<str>>, redirect: str }
@derive(json.Json)
struct Answer { status: u32, headers: Vec<Vec<str>>, body: str, exact: bool, mark: bool }
priv fn time() -> f64 { js.expr("Date.now()") }
priv layer At: std.sys.Clock {
    fn now() -> u64 { time().to_u64() * 1000000 }
    fn wall() -> std.time.Timestamp { std.time.Timestamp { ns: time().to_i64() * 1000000 } }
    fn zone_offset(_t: std.time.Timestamp) -> i64 fails { std.sys.IoError } { 0 }
    fn sleep(_d: std.time.Duration) {}
}
priv layer Served(reply: js.Fn<fn(str) -> str>): host.Net {
    fn send(move r: host.Request) -> host.Response fails { host.NoAnswer } {
        let asked = Asked { method: "\${r.method}".replace("Method.", "").upper(), url: r.url, headers: [[a.clone(), b.clone()] for (a, b) in r.headers], redirect: if r.redirects == .Refuse { "error" } else { "follow" } }
        let got = json.try_decode<Answer>(reply.call1(json.encode(asked))) ?? fail .Unreachable { detail: "gone" }
        if chars.units(got.body) > r.most.to_u64() { fail .TooLong }
        host.Response { status: got.status, headers: [(pair[0].clone(), pair[1].clone()) for pair in got.headers], body: got.body, is_utf8: got.exact, has_mark: got.mark }
    }
}
/// Opens what \`next\` says, and tells it each time what came of it.
pub fn walk(next: fn(move str) -> str, reply: js.Fn<fn(str) -> str>) {
    provide { Served(reply), github.Trees.Brief, At } {
        let last = ""
        while true {
            let step = json.try_decode<Step>(next(last.clone())) ?? Step { last: true }
            if step.last { break }
            let from = github.Link { url: step.url, raw: step.raw, name: step.name }
            last = try { if step.href is .Some(href) { github.follow_public(from, href)?.raw } else { github.read_public(from)? } } catch { f => "!\${f.text()}" }
        }
    }
}`,
  ['github'],
  { onlyFast: true }
);
console.log(`seed ${seed}`);

test('links are read as the original reads them', () => {
  const r = random(seed);
  const hosts = [
    'https://github.com',
    'github.com',
    'HTTPS://GitHub.com',
    'raw.githubusercontent.com',
    'https://raw.githubusercontent.com',
  ];
  const others = [
    'http://github.com',
    'https:/github.com',
    'https://gist.github.com',
    'https://github.com:80',
    'https://me@github.com',
    'https://gïthub.com',
  ];
  const parts = [
    'refs',
    'heads',
    'tags',
    'main',
    'feature%2Fguide',
    'a%2fb%2Fc',
    'docs',
    'Café',
    '%20',
    '100%25',
    '\u{1F469}',
    "it's (1)!*",
    '~',
    '%7E',
  ];
  const traps = [
    '%2e%2E',
    '..',
    '.',
    '',
    'a%5Cb',
    'a\\b',
    '%ff',
    '%00',
    '%C2%85',
    'a b',
    '\uD800',
  ];
  const files = ['A%20%23.md', 'x.MDX', 'ü.markdown', '.md'];
  const ends = ['', '', '?plain=1#L2', '?', '\n', '  ', '\uFEFF', '?a?b#c'];
  let found = 0;
  for (let i = 0; i < 20000; i++) {
    // Most links are right, and the others have something wrong in one place or two.
    const one = (right, wrong) => r.pick(r.chance(0.95) ? right : wrong);
    const host = one(hosts, others);
    const kind = /raw/.test(host) ? [] : ['blob', 'raw'];
    const text =
      one(['', '', ' ', '\u00A0'], ['x ', '<']) +
      [
        host,
        one(['owner', 'o-w_n'], ['o.x', '', 'ö']),
        one(['repo', 'a.b'], ['..', '.', '', 'x y']),
        ...(r.chance(0.03)
          ? [r.pick(['tree', 'Blob', ''])]
          : kind.length
            ? [r.pick(kind)]
            : []),
        ...Array.from({ length: r.below(5) }, () => one(parts, traps)),
        one(files, ['z.md.exe', 'md', 'a.mdx%20', 'a%2Fb.md']),
      ].join('/') +
      one(ends, ['#x y', '/', '&x']);
    const wanted = githubFile(text);
    if (wanted) found++;
    assert.deepEqual(
      fast.link(text),
      wanted && { url: wanted.url, raw: wanted.rawUrl, name: wanted.name },
      JSON.stringify(text)
    );
  }
  assert.ok(found > 5000 && found < 18000, `${found} links`);
});

const folders = [
  'docs',
  'docs',
  'content',
  '(app)',
  '[framework]',
  '()',
  '(',
  '01-start',
  '1.5-x',
  '001-x',
  'v1',
  'V12',
  'v1.2',
  'v1.',
  'v',
  'en',
  'ja',
  'en-US',
  'pt-Brasil',
  'api',
  'API',
  'Guide',
  'page',
  'index',
  'ünï',
  'ÜNÏ',
  'a b',
];
const files = [
  'index.md',
  'README.md',
  'Index.ja.mdx',
  'page.mdx',
  'Page.md',
  'guide.mdx',
  'guide.ja.mdx',
  'Guide.en-US.md',
  'guide.markdown',
  '01-start.md',
  '2.x.md',
  '12-.md',
  'start.markdown',
  'tx.mdx',
  'a.b.c.md',
  '[slug].mdx',
  '(x).md',
  '.md',
  '.ja.md',
  'İ.md',
  'ß.md',
  'Ss.md',
  'logo.png',
  'v2.md',
];

test('links between pages lead where the original follows them', () => {
  const r = random(seed + 1);
  let found = 0;
  for (let round = 0; round < 400; round++) {
    const names = r.some(folders, 6).concat('docs');
    const place = (most) => r.some(names, most);
    const paths = [
      ...new Set(
        Array.from({ length: 2 + r.below(60) }, () =>
          [...place(4), r.pick(files)].join('/')
        )
      ),
    ];
    const pages = repositoryPages(paths);
    for (let i = 0; i < 40; i++) {
      const source = r.chance(0.9)
        ? r.pick(paths)
        : [...place(3), 'none.md'].join('/');
      // Mostly the address of a page that is there.
      let to = r.chance(0.8)
        ? r.pick(paths).split('/')
        : [...place(3), r.pick(files)];
      if (r.chance(0.5)) to = to.filter((name) => !/^[([]/.test(name));
      if (r.chance(0.3)) to = to.slice(r.below(to.length));
      let name = to.join('/');
      if (r.chance(0.6))
        name = name
          .replace(/(?:\.ja)?\.(?:mdx?|markdown)$/, '')
          .replace(/\/?(?:index|README|page)$/, '');
      if (r.chance(0.3)) name = name.replace(/\d+-/, '').toLowerCase();
      if (r.chance(0.3)) name = encodeURI(name);
      const href =
        r.pick(['/', '/', '/docs/', './', '../', '../../', '', '/./']) +
        name +
        r.pick(['', '', '', '/', '#x', '?a=1#b', '%ff']);
      const wanted = findPage(pages, source, href);
      if (wanted) found++;
      assert.equal(
        fast.page(paths, source, href),
        wanted,
        JSON.stringify({ seed, source, href, paths })
      );
    }
  }
  assert.ok(found > 1000, `${found} pages`);
});

/** Public repositories, with a branch, one with a slash in its name, a tag and a commit. */
class Server {
  requests = [];
  constructor(r) {
    this.r = r;
    this.trees = new Map();
    for (const name of ['owner/repo', 'o/docs.site'])
      for (const ref of [
        'main',
        'feature/guide',
        'refs/tags/v1',
        'refs/heads/main',
        'a1b2c3',
      ])
        this.trees.set(`${name}/${ref}`, [
          ...new Set(
            Array.from({ length: 12 }, () =>
              [...r.some(['docs', 'en', 'a b', 'ünï'], 2), r.pick(files)].join(
                '/'
              )
            )
          ),
        ]);
  }
  ask(request) {
    const { r } = this;
    this.requests.push(request);
    if (r.chance(0.03)) return;
    if (r.chance(0.05))
      return {
        status: r.pick([401, 403, 404, 410, 429, 500, 204]),
        headers: r.pick([
          {},
          { 'retry-after': '5' },
          { 'x-ratelimit-remaining': '0' },
        ]),
        body: null,
      };
    const { origin, pathname } = new URL(request.url);
    const parts = pathname.slice(1).split('/').map(decodeURIComponent);
    if (origin === 'https://api.github.com') {
      const paths = this.trees.get(
        [parts[1], parts[2], ...parts.slice(5)].join('/')
      );
      if (!paths) return { status: 404, headers: {}, body: '{}' };
      const tree = [
        ...paths.map((path) => ({ path, type: 'blob', mode: '100644' })),
        { path: 'docs', type: 'tree' },
        { type: 'blob' },
      ];
      return {
        status: 200,
        headers: {},
        body: r.pick([
          ...Array(20).fill(JSON.stringify({ tree, truncated: r.chance(0.2) })),
          '{}',
          '[',
          '{"tree":7}',
        ]),
      };
    }
    // The host stops reading a long file before anyone can look at its kind.
    if (r.chance(0.05))
      return { status: 200, headers: {}, body: 'x'.repeat(2097153) };
    for (const [root, paths] of this.trees)
      if (
        parts.join('/').startsWith(root + '/') &&
        paths.includes(parts.join('/').slice(root.length + 1))
      )
        return {
          status: 200,
          headers: r.pick([
            ...Array(12).fill({}),
            { 'content-type': 'text/plain; charset=utf-8' },
            { 'content-type': 'Text/HTML; charset=utf-8' },
            { 'content-type': 'application/json' },
            { 'content-type': 'application/jsonp' },
            { 'content-length': '9000000' },
          ]),
          body: r.pick([
            '# Hello\n',
            '\uFEFF# Notes\r\n',
            'Ένα 👩‍👩‍👧\n',
            '',
            'a\0b',
            Uint8Array.of(0x63, 0xe9),
          ]),
        };
    return { status: 404, headers: {}, body: 'Not Found' };
  }
  fetch = async (url, init) => {
    const request = new Request(url, init);
    assert.equal(init.referrerPolicy, 'no-referrer');
    const answer = this.ask({
      method: request.method,
      url,
      headers: Object.fromEntries(request.headers),
      redirect: request.redirect,
    });
    if (!answer) throw new TypeError('fetch failed');
    return new Response(answer.body, {
      status: answer.status,
      headers: { 'content-type': '', ...answer.headers },
    });
  };
  reply = (text) => {
    const { headers, ...request } = JSON.parse(text);
    const answer = this.ask({
      ...request,
      headers: Object.fromEntries(
        headers.map(([name, value]) => [name.toLowerCase(), value])
      ),
    });
    if (!answer) return '';
    const bytes = Buffer.from(answer.body ?? '');
    const body = new TextDecoder().decode(bytes);
    return JSON.stringify({
      status: answer.status,
      headers: Object.entries(answer.headers),
      body,
      exact: Buffer.from(
        new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes)
      ).equals(bytes),
      mark: bytes[0] === 0xef,
    });
  };
}

test('walks through public repositories ask and answer as the original does', async () => {
  const signal = new AbortController().signal;
  const seen = {};
  for (let round = 0; round < 60; round++) {
    const walk = async (run) => {
      const server = new Server(random(seed + round * 3));
      const r = random(seed + round * 3 + 1);
      const log = [];
      let now = 1_700_000_000_000;
      let left = 60;
      let step;
      const next = (last) => {
        if (step) log.push({ step, last, requests: server.requests.splice(0) });
        if (!left--) return '{"last":true}';
        now += r.pick([0, 1000, 60_000, 299_999, 300_000]);
        const [root, paths] = r.pick([...server.trees]);
        const [owner, name, ...ref] = root.split('/');
        const path = r.chance(0.95)
          ? (r.pick(paths.filter((path) => !path.endsWith('.png'))) ??
            'none.md')
          : 'docs/none.md';
        const file = githubFile(
          `https://raw.githubusercontent.com/${owner}/${name}/${ref.join('/')}/${path.split('/').map(encodeURIComponent).join('/')}`
        );
        step = { url: file.url, raw: file.rawUrl, name: file.name };
        if (r.chance(0.04))
          step[r.pick(['url', 'raw', 'name'])] = 'https://other.test/x.md';
        if (r.chance(0.6))
          step.href =
            r.pick(['./', '/', '/docs/', '']) +
            r.pick(paths).replace(r.pick([/\.mdx?$/, / /]), '') +
            r.pick(['', '#x']);
        return JSON.stringify(step);
      };
      const { now: real } = Date;
      Date.now = () => now;
      await run({ server, next });
      Date.now = real;
      return log;
    };
    const wanted = await walk(async ({ server, next }) => {
      const pages = createGitHubPages();
      const { fetch } = globalThis;
      globalThis.fetch = server.fetch;
      for (let last = '', text; ; ) {
        text = JSON.parse(next(last));
        if (text.last) break;
        const file = { url: text.url, rawUrl: text.raw, name: text.name };
        last = await (
          text.href === undefined
            ? readGitHubFile(file, signal).then((doc) => doc.githubSource)
            : pages
                .find(file, text.href, signal)
                .then((to) => to?.rawUrl ?? '!none')
        ).catch((error) => '!' + error.message);
      }
      globalThis.fetch = fetch;
    });
    const got = await walk(({ server, next }) => fast.walk(next, server.reply));
    for (const [i, one] of wanted.entries()) {
      const kind = one.last.startsWith('!')
        ? one.last.slice(0, 40)
        : one.step.href === undefined
          ? 'read'
          : 'followed';
      seen[kind] = (seen[kind] ?? 0) + 1;
      // The original leaves it to its caller to say that there is no page.
      if (one.last === '!none') one.last = '!' + got[i].last.slice(1);
      assert.deepEqual(got[i], one, `seed ${seed}, round ${round}, step ${i}`);
    }
  }
  if (process.env.SHOW) console.log(seen);
});

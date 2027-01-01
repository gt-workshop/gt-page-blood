// Opening the Markdown of a site, against the original on sites that answer in random ways.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createIntegrations } from '../../../apps/page/src/library/integrations.ts';
import { readMarkdownFile } from '../../../apps/page/src/library/documents.ts';
import { both } from './both.mjs';
import { chance, pick, seed, some } from './random.mjs';

const [ask, askNatively] = await both(
  `
pub fn answer(q: Vec<str>) -> str {
    match q[0] {
        "link" => if library.link_text(q[1], q[2]) is .Some(text) { link(library.markdown_link(text)) } else { "null" }
        "follow" => link(library.follow_markdown(library.Document { id: "a", markdown_url: if q[1].is_empty() { .None } else { .Some(q[1].clone()) }, content: library.blank_page(), created_at: 0.0, updated_at: 0.0 }, q[2]))
        "open" => open(q[1], json.try_decode<Vec<Turn>>(q[2]) ?? [], json.try_decode<Vec<Vec<str>>>(q[3]) ?? [])
        _ => "null"
    }
}
@derive(json.Json)
struct Link { url: str, loading: str, discover: bool }
fn link(found: Option<library.Link>) -> str {
    if found is .Some(l) { json.encode(Link { url: l.url.clone(), loading: l.loading.clone(), discover: l.is_guess }) } else { "null" }
}
/// A request that the site, or our server, answers, and how.
@derive(json.Json)
struct Turn { url: str, method: str, failed: str, status: u32, kind: str, body: str, is_exact: bool }
fn turn_of(t: Turn) -> host.Turn {
    let answer: Result<host.Response, host.NoAnswer> = match t.failed {
        "long" => .Err(.TooLong)
        "gone" => .Err(.Unreachable { detail: "" })
        _ => .Ok(host.Response { status: t.status, headers: [("content-type", t.kind.clone())], body: t.body.clone(), is_utf8: t.is_exact })
    }
    let method: host.Method = match t.method { "POST" => .Post, "HEAD" => .Head, _ => .Get }
    host.Turn { method, url: t.url.clone(), answer }
}
@derive(json.Json)
struct Outcome { asked: Vec<str>, name: str = "", format: Option<library.Format>, url: Option<str>, problem: str = "" }
fn open(url: str, turns: Vec<Turn>, unreadable: Vec<Vec<str>>) -> str {
    provide { std.sys.Clock.Fixed, host.Net.Stocked([turn_of(t) for t in turns]) } { from_site(url, unreadable) }
}
fn from_site(url: str, unreadable: Vec<Vec<str>>) -> str needs { std.sys.Clock, host.Net, host.Asked } {
    provide { library.Downloads.Relayed } {
        let page = library.web_page(url) ?? return "null"
        let got = try library.open_page(page, { name, text => read(name, text, unreadable) })
        let asked = ["\${if r.method == .Post { "POST" } else { "GET" }} \${r.url} \${r.body}" for r in host.Asked.requests() if r.method != .Head]
        json.encode(match got {
            .Ok(d) => Outcome { asked, name: d.title[0..d.title.rfind(".") ?? 0].clone(), format: d.import_format, url: d.markdown_url.clone() }
            .Err(why) => Outcome { asked, format: .None, url: .None, problem: why.problem().text() }
        })
    }
}
fn read(name: str, text: str, unreadable: Vec<Vec<str>>) -> Option<library.Document> {
    let format = library.markdown_format(name)
    if format == .Mdx && unreadable.any({ texts => texts[0] == text }) { return .None }
    .Some(library.Document { id: "", title: name.clone(), import_format: .Some(format), content: library.blank_page(), created_at: 0.0, updated_at: 0.0 })
}
`,
  ['chars', 'host', 'json', 'library', 'segments', 'texts', 'urls']
);

const registry = createIntegrations();
const own = 'http://localhost:9463';
const link = (found) =>
  found?.provider === 'markdown'
    ? { url: found.url, loading: found.loading, discover: found.discover }
    : null;
const sites = ['https://example.org', 'example.org', 'https://a.b.co:8080'];
const ways = ['/docs', '/docs/', '', '/', '/a.md', '/x/B.MDX', '/c.markdown'];
const ends = ['', '', '?a=1', '#top', '?safe=1#x'];
const address = () => pick(sites) + pick(ways) + pick(ends);

test('links that someone pastes or follows', () => {
  const around = ['', '', ' ', '\n', 'https://gt.page/', own + '/', 'x '];
  for (let i = 0; i < 600; i++) {
    const text = pick(around) + address() + pick(['', '', ' ', '\u00a0y']);
    const input = chance(0.2) ? text.replace('://', ':/') : text;
    const where = `seed ${seed}: ${JSON.stringify(input)}`;
    ask(['link', input, own], link(registry.resolve(input, own)), where);
  }
  const hrefs = ['./b', '../c.md#d', '/e', '?f', '#g', 'https://h.io/i', ''];
  for (let i = 0; i < 300; i++) {
    const markdownUrl = chance(0.2) ? '' : registry.resolve(address()).url;
    const href = pick([...hrefs, 'mailto:a@b.co', 'j k.md', '//l.io/m', 'n']);
    const followed = registry.follow({ markdownUrl }, href);
    const where = `seed ${seed}: ${href} in ${markdownUrl}`;
    ask(['follow', markdownUrl, href], link(followed), where);
  }
});

const long = 'a'.repeat(2 * 1024 * 1024 + 1);
const bodies = [
  ...['# Guide', '# Guide', '<Note value={42} />', '<Broken>{', '', ' \n'],
  ...['bad\0', '<html>', ' <!DOCTYPE html>\n<p>', '<headline>', long],
  ...['caf\u00e9 \u4f60', Uint8Array.of(0x63, 0xff)],
];
const kinds = [
  ...['text/markdown', 'text/markdown; charset=utf-8', 'text/mdx', ''],
  ...['text/plain', 'text/html', 'application/x-mdx', 'application/json'],
];
/** What a server answers, and the same for the original's `fetch`. */
function reply() {
  const body = pick(bodies);
  const isText = typeof body === 'string';
  return {
    failed: chance(0.15) ? 'gone' : body === long ? 'long' : '',
    status: pick([200, 200, 200, 200, 404, 413, 500]),
    kind: pick(kinds),
    body: isText ? (body === long ? '' : body) : 'c\ufffd',
    isExact: isText,
    original: body,
  };
}

/** Our own server says itself what is too large. */
function relayed() {
  const turn = reply();
  return turn.failed === 'long' ? { ...turn, status: 200, kind: '' } : turn;
}

test('where the Markdown of a page is found', async (t) => {
  const unreadable = [];
  for (const text of bodies.filter((body) => typeof body === 'string'))
    await readMarkdownFile('a.mdx', text).catch(() => unreadable.push([text]));
  const problems = new Map();
  for (let i = 0; i < 300; i++) {
    const url = pick(sites) + pick(ways);
    const page = registry.resolve(url);
    const base = page.url.endsWith('/') ? page.url + 'index' : page.url;
    const urls = ['', '.md', '.mdx', '.markdown'].map((end) => base + end);
    const turns = [...new Set([page.url, ...urls])].map((url) => ({
      ...{ url, method: 'GET' },
      ...(chance(0.5)
        ? { ...reply(), failed: '', status: 404 }
        : chance(0.3)
          ? { ...reply(), failed: 'gone' }
          : reply()),
    }));
    turns.push({ url: '/markdown', method: 'POST', ...relayed() });
    const asked = [];
    const mock = t.mock.method(globalThis, 'fetch', async (url, options) => {
      const method = options.method ?? 'GET';
      asked.push(`${method} ${url} ${options.body ?? ''}`);
      const turn = turns.find((t) => t.url === url && t.method === method);
      if (turn.failed === 'gone') throw new TypeError('gone');
      const { status, kind, original } = turn;
      const headers = kind ? { 'content-type': kind } : {};
      const response = new Response(original, { status, headers });
      // A text would come with a type of its own.
      if (!kind) response.headers.delete('content-type');
      return response;
    });
    const context = { drafts: [], signal: new AbortController().signal };
    const outcome = await page.open(context).then(
      ({ doc }) => ({
        ...{ name: doc.title, format: doc.importFormat, url: doc.markdownUrl },
        problem: '',
      }),
      (error) => ({ name: '', problem: error.message })
    );
    mock.mock.restore();
    problems.set(outcome.problem, (problems.get(outcome.problem) ?? 0) + 1);
    const given = turns.map(({ original, ...turn }) => turn);
    // Ours asks what it is that is too long.
    for (const turn of given.filter(({ failed }) => failed === 'long'))
      given.push({ ...turn, method: 'HEAD', failed: '' });
    const question = ['open', url, JSON.stringify(given)];
    ask(
      [...question, JSON.stringify(unreadable)],
      { asked, ...outcome },
      `seed ${seed}: ${url} ${JSON.stringify(given)}`
    );
  }
  assert.ok(problems.size > 3, [...problems.keys()].join('\n'));
});

test('the native program gives the same answers', () => askNatively());

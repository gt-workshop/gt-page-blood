// Addresses, links between pages, headings and settings, against the original's functions on random inputs.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { headingIndex } from '../../../apps/page/src/editor/headings.ts';
import { starterDocs } from '../../../apps/page/src/library/documents.ts';
import { markdownAddress } from '../../../apps/page/src/library/markdownAddress.ts';
import {
  markdownMediaType,
  readMarkdownSource,
} from '../../../apps/page/src/library/markdownSource.ts';
import {
  findPage,
  repositoryPages,
} from '../../../apps/page/src/library/pageLinks.ts';
import { sourceUrl } from '../../../apps/page/src/library/sourceUrl.ts';
import { both } from './both.mjs';
import { chance, line, pick, random, seed, some } from './random.mjs';
import { defaultSettings, readSettings } from './settings.mjs';

const [ask, askNatively] = await both(
  `
pub fn answer(q: Vec<str>) -> str {
    match q[0] {
        "web" => if library.web_page(q[1]) is .Some(page) { json.encode(Page { url: page.url, name: page.name, direct: page.is_file }) } else { "null" }
        "source" => json.encode(library.source_url(q[1], q[2]))
        "page" => json.encode(library.find_page(library.repository_pages(json.try_decode<Vec<str>>(q[1]) ?? []), q[2], q[3]))
        "heading" => json.encode(library.heading_index(json.try_decode<Vec<str>>(q[1]) ?? [], q[2]))
        "settings" => json.encode(library.WritingSettings.read(json.parse(q[1]) ?? json.null()))
        "usual" => json.encode(library.WritingSettings.usual())
        "media" => if library.media_type(q[1]) is .Some(kind) { "\\"\${spelled(kind)}\\"" } else { "null" }
        "markdown" => json.encode(library.is_markdown(q[1]))
        "starters" => starters()
        _ => "null"
    }
}
@derive(json.Json)
struct Page { url: str, name: str, direct: bool }
fn spelled(kind: library.MediaType) -> str { match kind { .Md => "md", .Mdx => "mdx", .Plain => "plain" } }
@derive(json.Json)
struct Starter { title: str, format_version: u32, content: json.Value, created_at: f64, updated_at: f64 }
fn starters() -> str {
    provide { std.sys.Clock.Fixed, std.sys.Random.Fixed } {
        json.encode([Starter { title: d.title.clone(), format_version: d.format_version, content: d.content.clone(), created_at: d.created_at, updated_at: d.updated_at } for d in library.starter_documents()])
    }
}
`,
  ['chars', 'host', 'json', 'library', 'segments', 'texts', 'urls']
);
const rounds = 1500;

const schemes = ['https://', 'https://', 'https:/', 'HTTPS://', 'http://', ''];
const hosts = [
  ...['example.org', 'Example.ORG', 'a.b', 'a.bc', 'localhost', 'docs.a-b.io'],
  ...['github.com', 'github.com.org', 'raw.githubusercontent.com', 'a.co-'],
  ...['docs.google.com', 'mygithub.com', '127.0.0.1', 'example.org:8080', ''],
  ...['example.org:443', 'example.org:x', 'user@example.org', 'readme.md'],
  ...['-a.com', 'a-.com', 'a..com', 'a_b.com', 'x.c0', 'x.0c', 'docs.v2.md'],
];
const parts = [
  ...['docs', 'guide.md', 'README.MD', 'a.mdx', 'b.markdown', 'index', '', ''],
  ...['.', '..', '%2e%2e', '%2F', '%5c', '%00', '%zz', '%', '%E4%BD%A0.md'],
  ...['é', '你好.md', 'a%20b', "it's", '[x]', '{a}', 'a^b', 'a|b', '`', '~'],
  ...['a;b', 'a=b', 'a+b', 'a:b', 'a@b', 'A%2fB', '%F0%9F', '👩‍🚀', '*', '!'],
];
const address = () =>
  pick(schemes) +
  pick(hosts) +
  pick(['', '/', '/']) +
  some(0, 4, () => pick(parts)).join('/') +
  pick(['', '', '', '/', '//', '?a=b', '#c', '?a=/x.md#d/e', '#?']);

test('addresses of pages and files', () => {
  for (let i = 0; i < rounds * 2; i++) {
    const input =
      pick(['', '', '', ' ', '\n']) +
      address() +
      pick(['', '', '', ' ', '<', '"', ' b', '\\', '\u0085']);
    // Natively, a server's name may have a joined emoji in it, which browsers refuse.
    const native = !/^[^/?#]*(?:\/{2}[^/?#]*)?\u200d/.test(input);
    const where = `seed ${seed}: ${input}`;
    ask(['web', input], markdownAddress(input), where, native);
  }
  for (const length of [4096, 4097]) {
    const input = 'https://example.org/'.padEnd(length, 'é');
    ask(['web', input], markdownAddress(input), `${length}`);
  }
});

test('the source inside an address of GT Page', () => {
  for (let i = 0; i < rounds * 2; i++) {
    const inner = chance(0.3) ? encodeURIComponent(address()) : address();
    const path = pick(['/', '/', '/', '', '//']) + inner.split(/[?#]/, 1)[0];
    const query = pick(['', '', '?safe=1', '?tab=t.1', '?a=b+c&tab=%20', '?']);
    const where = `seed ${seed}: ${path} ${query}`;
    ask(['source', path, query], sourceUrl(path, query), where);
  }
});

const folders = [
  ...['docs', 'guide', '(app)', '[slug]', '01-start', '2.setup', 'content'],
  ...['v2', 'V1.10', 'v12', 'en', 'ja', 'pt-BR', 'api', '100-a', '1-2', 'Api'],
];
const files = [
  ...['index', 'README', 'page', 'a', 'b', 'a.ja', 'a.fr', 'b.ja', '01-a'],
  ...['a.b', 'Client #1', 'start', 'Setup', '(a)', 'index.ja', 'é'],
];
const file = () =>
  [
    ...some(0, 3, () => pick(folders)),
    pick(files) + pick(['.md', '.mdx', '.md', '.mdx', '.markdown', '.MD', '']),
  ].join('/');

test('the file that a link in a repository leads to', () => {
  for (let i = 0; i < rounds; i++) {
    const paths = some(1, 30, file);
    const source = chance(0.8) ? pick(paths) : file();
    const near = pick(paths).split('/').slice(random(3));
    const named = near.join('/').replace(/\.\w+$/, pick(['', '$&']));
    const plain = named.replace(/\d+[-.]|[([]\w+[)\]]\/?|index$/g, '');
    const href =
      pick(['', './', '../', '../../', '/', '/', '/docs/', '/x/']) +
      pick([named, plain, plain, file(), '', '%ff']) +
      pick(['', '', '', '/', '#a', '?b=c#d']);
    const encoded = chance(0.5) ? href.replaceAll(' ', '%20') : href;
    ask(
      ['page', JSON.stringify(paths), source, encoded],
      findPage(repositoryPages(paths), source, encoded),
      `seed ${seed}: ${encoded} in ${source} of ${paths}`
    );
  }
});

test('the heading that a link leads to', () => {
  const ids = ['', '', ' [#own]', ' {#own}', ' {/* #own-2 */} ', ' [#a b]'];
  const odd = ['[#x] y', '{#a}]', '[[#a]', '{/*#a*b*/}', '[#]', '[a#b]', 'Σ'];
  const title = () =>
    chance(0.1) ? pick(odd) : pick(['Usage', 'A_b', line(3)]) + pick(ids);
  for (let i = 0; i < rounds; i++) {
    const titles = some(0, 6, title);
    const wanted = (titles.length ? pick(titles) : 'x').trim().toLowerCase();
    const id = pick(['own', 'own-2', 'usage', 'usage-1', 'x', 'a', '%ff', '']);
    const made = encodeURIComponent(
      wanted.replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, '').replaceAll(' ', '-')
    );
    const hash = pick(['#', '#', '']) + pick([id, made, `${made}-1`]);
    const index = headingIndex(titles, hash);
    ask(
      ['heading', JSON.stringify(titles), hash],
      index < 0 ? null : index,
      `seed ${seed}: ${hash} in ${JSON.stringify(titles)}`
    );
  }
});

test('saved settings', () => {
  ask(['usual'], defaultSettings, 'usual');
  const number = () => pick([1, 9, 10, 14, 18, 19, 0, -1, 1.5, '10', null, 12]);
  const kind = () =>
    pick(['a.b', 'spelling.typo', 'a', 'a.', ' .b', 'a.b.c', 7]);
  for (let i = 0; i < rounds; i++) {
    const saved = pick([
      {
        target: { hard: number(), veryHard: number(), more: 1 },
        disabled: some(0, 2, kind),
      },
      { target: { hard: 10, veryHard: 14 }, disabled: some(0, 3, kind) },
      { target: { hard: number(), veryHard: 18 }, disabled: [] },
      pick([
        ...[null, 7, 'a', [], {}, { target: { hard: 1, veryHard: 2 } }],
        ...[
          { target: [], disabled: [] },
          { target: null, disabled: [] },
        ],
        { target: { hard: 1, veryHard: 2 }, disabled: {} },
      ]),
    ]);
    const text = JSON.stringify(saved);
    ask(['settings', text], readSettings(saved), `seed ${seed}: ${text}`);
  }
});

test('what counts as Markdown', async () => {
  for (let i = 0; i < rounds; i++) {
    const type =
      pick(['text/', 'application/', 'TEXT/', 'image/', '']) +
      pick(['', '', 'x-', 'X-']) +
      pick([
        'markdown',
        'mdx',
        'plain',
        'octet-stream',
        'html',
        'MDX',
        'json',
      ]) +
      pick(['', '', ';charset=utf-8', ' ; a=b', 'x']);
    const answer = new Response('', { headers: { 'content-type': type } });
    ask(['media', type], markdownMediaType(answer), `seed ${seed}: ${type}`);
  }
  ask(['media', ''], markdownMediaType(new Response(null)), 'no type');
  const signal = new AbortController().signal;
  for (let i = 0; i < rounds; i++) {
    const text =
      pick(['', '', ' ', '\n\t', '\u00a0', 'a']) +
      pick([
        '<!doctype',
        '<!DOCTYPE',
        '<html',
        '<HEAD',
        '<body',
        '<',
        '\0',
        '',
      ]) +
      pick([
        '',
        ' html',
        '\n HTML',
        ' htmlx',
        '>',
        'er',
        '-a',
        '_',
        'é',
        ' a',
      ]) +
      pick(['', '>', ' b', 'c']);
    const answer = await readMarkdownSource(new Response(text), signal).then(
      () => true,
      () => false
    );
    ask(['markdown', text], answer, `seed ${seed}: ${JSON.stringify(text)}`);
  }
});

test('the documents of a new library', () => {
  const { now } = Date;
  Date.now = () => 0;
  const documents = starterDocs();
  Date.now = now;
  for (const document of documents) delete document.id;
  assert.equal(documents.length, 4);
  ask(['starters'], documents, 'starters');
});

test('the native program gives the same answers', askNatively);

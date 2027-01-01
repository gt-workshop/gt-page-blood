/** The guides of the documentation, and the pages and texts that the build makes of them. */
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  Guide_searched,
  Place_file,
  PLACES,
  PRODUCTS,
  Product_name,
  REPOSITORY,
  guideBody,
  readGuide,
  search,
  type Guide,
  type Product,
} from '#blood/docs/docs.js';
import { seedOr } from '../../../tools/bloodjs/test/seeds.mts';
import { root } from '../build/folders.ts';
import { color } from '../docs/colors.ts';
import { readGuides } from '../docs/guides.ts';
import { visit } from './visit.ts';

const original = join(root, 'apps/docs');
const content = join(original, 'content');
const { origin, get, read } = await visit('docs');
const guides = await readGuides();
const pages = new Map<string, string>();
for (const { path } of guides) pages.set(path, await read(`/${path}`));
/** What the original makes of the same guides. */
type Compiled = Pick<Guide, 'title' | 'description' | 'sections'>;
const { compileGuide } = (await import(join(original, 'markdown.ts'))) as {
  compileGuide: (text: string) => Compiled;
};

test('each guide has one file', () => {
  const files = globSync('**/*.md', { cwd: content });
  assert.deepEqual(PLACES.map(Place_file).sort(), files.sort());
});

test('guides say the same as in the original', () => {
  for (const { markdown, path, title, description, sections } of guides) {
    assert.ok(title && description && sections.length);
    for (const { id, title, text } of sections) {
      assert.match(id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      assert.ok(title.trim() && text.trim(), `${path}#${id}`);
    }
    const theirs = compileGuide(markdown);
    assert.equal(title, theirs.title);
    assert.equal(description, theirs.description);
    assert.deepEqual(sections, theirs.sections);
  }
});

test('every link between guides leads to one that is there, and to a place in it', () => {
  const ids = (html: string) =>
    Array.from(html.matchAll(/<h2 id="([^"]+)"/g), ([, id]) => id!);
  for (const guide of guides) {
    const page = pages.get(guide.path)!;
    assert.deepEqual(
      ids(page),
      guide.sections.map(({ id }) => id)
    );
    for (const [, href] of page.matchAll(/<a[^>]* href="([^"]+)"/g)) {
      const to = new URL(href!, `${origin}/${guide.path}`);
      // The guide begins with `content`, which the first link skips to.
      if (to.origin !== origin || /\.(?:md|txt)$|^#content$/.test(href!))
        continue;
      const found = pages.get(to.pathname.slice(1));
      assert.ok(found, `${guide.path} leads to ${href}`);
      if (to.hash) assert.ok(ids(found).includes(to.hash.slice(1)), href);
    }
  }
});

test('code has colors, and its text is the same as before', () => {
  const code = "const tag = '<button>';";
  const text = `# Guide\n\nIntro.\n\n## Demo\n\n\`\`\`ts\n${code}\n\`\`\``;
  const guide = readGuide(PLACES[0]!, text, color);
  const html = guideBody({ guides: [guide], editor: '', origin: '' }, guide);
  const [, shown] = /<pre><code>(.*?)<\/code>/s.exec(html)!;
  assert.match(shown!, /class="hljs-keyword"/);
  assert.match(shown!, /&lt;button&gt;/);
  assert.equal(
    shown!
      .replace(/<[^>]+>/g, '')
      .replace('&lt;', '<')
      .replace('&gt;', '>')
      .replaceAll('&#x27;', "'"),
    code
  );
  assert.doesNotMatch(guide.sections[0]!.text, /const tag/);
});

test('the example shows what the guide about writing says', () => {
  const page = pages.get('page/writing')!;
  assert.match(page, /<mark data-issue="english\.passive">was written<\/mark>/);
  assert.match(page, /<span data-issue="english\.passive">Passive voice/);
  assert.equal(page.match(/class="example"/g)!.length, 1);
});

test('the search finds the guide and the section that someone means', () => {
  const index = guides.map(Guide_searched);
  const find = (query: string) => {
    const [first] = search('page', index, query);
    return first && [index[first.guide]!.path, first.id].join('#');
  };
  assert.equal(search('page', index, '   ').length, index.length);
  assert.deepEqual(search('page', index, 'zzzznoresult'), []);
  assert.equal(find('  API   REFERENCE '), 'grader/api#');
  assert.match(find('How do I recover my draft?')!, /^page\/documents#/);
  assert.equal(
    find('Restore a version'),
    'page/documents#save-and-restore-a-version'
  );
});

test('the search gives what the original gives', async () => {
  type Found = { guide: { path: string }; hash: string; title: string };
  const { searchGuides } = (await import(join(original, 'src/query.ts'))) as {
    searchGuides: (guides: object[], query: string) => Found[];
  };
  const seed = seedOr(1);
  let state = seed;
  const random = (below: number) => {
    state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
    return state % below;
  };
  for (const product of PRODUCTS) {
    const own = guides.filter(({ place }) => place.product === product);
    const index = own.map(Guide_searched);
    const theirs = own.map(({ path, markdown }) => ({
      ...compileGuide(markdown),
      path,
      product,
    }));
    const words = Array.from(
      new Set(
        index
          .map(({ markdown }) => markdown)
          .join(' ')
          .split(/\s+/)
      )
    );
    /** A word, a part of one, or one that says little. */
    const word = () => {
      const one = words[random(words.length)]!;
      const kind = random(6);
      if (kind === 0) return ['how', 'The', 'what', 'is', 'my'][random(5)]!;
      return kind === 1 ? one.slice(0, 1 + random(one.length)) : one;
    };
    const check = (query: string) =>
      assert.deepEqual(
        search(product, index, query).map(({ guide, id, title }) => [
          own[guide]!.path,
          id,
          title,
        ]),
        searchGuides(theirs, query).map((one) => [
          one.guide.path,
          one.hash,
          one.title,
        ]),
        `${JSON.stringify(query)}, seed ${seed}`
      );
    for (let i = 0; i < 1500; i++)
      check(Array.from({ length: 1 + random(3) }, word).join(' '));
  }
});

const text = async (path: string, status = 200) => {
  const answer = await get(`/${path}`);
  assert.equal(answer.status, status, path);
  assert.match(answer.headers.get('content-type')!, /^text\/plain\b/, path);
  return answer.text();
};

test('the address of a guide with .md gives exactly what was written', async () => {
  for (const place of PLACES) {
    const file = Place_file(place);
    const { path } = guides.find((one) => Place_file(one.place) === file)!;
    const written = readFileSync(join(content, file), 'utf8');
    assert.equal(await text(`${path}.md`), written, path);
  }
  await text('grader/missing.md', 404);
});

test('the list for agents has every guide at the address where they ask, and the whole text has them in order', async () => {
  const list = await text('llms.txt');
  for (const product of PRODUCTS)
    assert.ok(list.includes(`## ${Product_name(product)}\n`));
  assert.deepEqual(
    Array.from(list.matchAll(/\]\(([^)]+)\)/g), ([, to]) => to),
    guides.map(({ path }) => `${origin}/${path}.md`)
  );
  assert.equal(
    await text('llms-full.txt'),
    guides.map(({ markdown }) => markdown).join('\n')
  );
});

test('each guide ends with links to its Markdown on GitHub and to an issue about it', () => {
  for (const { path, place } of guides) {
    const [, footer] = /<footer class="article-footer">(.*?)<\/footer>/s.exec(
      pages.get(path)!
    )!;
    assert.match(footer!, /Edit this page.*Report an issue on GitHub/s);
    assert.deepEqual(
      Array.from(footer!.matchAll(/href="([^"]+)"/g), ([, to]) => to),
      [
        `${REPOSITORY}/edit/main/apps/docs/content/${Place_file(place)}`,
        `${REPOSITORY}/issues/new?title=${encodeURIComponent(`/${path}`)}`,
      ]
    );
  }
});

for (const product of PRODUCTS satisfies readonly Product[])
  test(`${Product_name(product)} opens with everything around a guide`, () => {
    const html = pages.get(product)!;
    const part = (name: string) =>
      new RegExp(`<${name}\\b[^>]*>(.*?)</${name}>`, 's').exec(html)![1]!;
    const sidebar = part('aside');
    assert.match(
      sidebar,
      /Switch documentation.*Get Started.*Quickstart.*Guides.*Reference/s
    );
    assert.match(
      sidebar,
      /href="\/page".*GT Page.*href="\/grader".*gt-grader/s
    );
    const label = `Switch documentation, ${Product_name(product)}`;
    assert.ok(sidebar.includes(`aria-label="${label}"`));
    assert.ok(part('header').includes('aria-label="Search docs"'));
    for (const name of [
      'On this page',
      'Copy page',
      'Next steps',
      'More ways to use this page',
    ])
      assert.ok(html.includes(`aria-label="${name}"`), name);
    for (const use of [
      'View as Markdown',
      'LLMs.txt',
      'LLMs full',
      'Open in Claude',
      'Open in ChatGPT',
    ])
      assert.ok(html.includes(use), use);
    assert.ok(html.includes(`href="/${product}.md"`));
    for (const assistant of ['https://claude.ai/new', 'https://chatgpt.com/']) {
      const question = html.split(`href="${assistant}?q=`)[1]!.split('"')[0]!;
      assert.match(decodeURIComponent(question), /^Read this .*https?:\/\//);
      assert.ok(question.endsWith(encodeURIComponent(`/${product}.md`)));
    }
  });

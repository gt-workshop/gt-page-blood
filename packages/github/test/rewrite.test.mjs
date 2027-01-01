// Drafts as the text of their files, compared with the original: random documents and real ones, with random edits. What
// didn't change has to stay as it was written.
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { mock, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseMarkdown } from '../../../apps/page/src/editor/markdown.ts';
import { UserError } from '../../../apps/page/src/editor/locale.ts';
import { integrationErrors } from '../../../apps/page/src/library/errors.ts';
import { githubText } from '../../../apps/page/src/library/githubChanges.ts';
import { build } from '../../../tools/bloodjs/test/build.mjs';
import { AT } from './clock.mjs';
import { Chance, seed, Texts } from '../../markdown/test/random.mjs';

/** How much later it is whenever somebody looks at the clock. Both give up their search after a tenth of a second. */
let pace = 0;
let now = 0;
Date.now = () => (now += pace);

const { fast } = await build(
  `
/// The text of a document, which is given as JSON, as the file with this path.
pub fn text(content: str, path: str, original: Option<str>) -> str {
    provide { At, library.files.Pictures.Given("<svg/>") } {
        try { written(json.parse(content) ?? fail github.Failure.Invalid, path, original)? } catch { why => "!\${why.text()}" }
    }
}
fn written(move content: json.Value, path: str, original: Option<str>) -> str needs { library.files.Pictures, std.sys.Clock } fails { github.Failure } {
    let source = library.Repo { name: "a/b", branch: "main", private: false }
    let w = github.Workspace { login: "a", source, repo: "a/b", branch: "main" }
    let target = library.GitHubTarget { login: "a", source: w.source.clone(), repo: w.repo.clone(), branch: w.branch.clone(), path: path.clone() }
    let d = library.Document {
        id: "1", title: "", content, created_at: 0.0, updated_at: 0.0
        github_target: .Some(target), github_dirty: .Some(true), github_source: original.clone()
    }
    let edits = github.edits_for(w, [d])?
    if edits.list.is_empty() { edits.undone[0].text.clone() } else { edits.list[0].text.clone() }
}
${AT}`,
  ['github', 'js', 'json', 'library', 'library.files'],
  { onlyFast: true }
);
console.log(`seed ${seed}`);
// Both write a whole file anew when they need more than a tenth of a second to find what changed, as can happen on a busy
// computer. Ours has a clock here that stands still, so the original gets one too.
mock.timers.enable({ apis: ['Date'] });

const FORMATS = ['md', 'mdx'];
/** What ours says when a file can't be read. The original has the reader's own error then. */
const NOT_MARKDOWN = `!${new UserError(integrationErrors.invalid).message}`;
/** A text as a document, or nothing when it can't be read as one. */
function read(text, format) {
  try {
    return parseMarkdown(text, format)?.toJSON();
  } catch (error) {
    if (!error.ruleId) throw error;
  }
}
/** The sample document's picture, which files hold, and a document with it. */
globalThis.fetch = async (address) => {
  assert.equal(address, '/landscape.svg');
  return new Response('<svg/>');
};
const SAMPLE = {
  type: 'doc',
  content: [
    { type: 'image', attrs: { src: '/landscape.svg', alt: 'A landscape' } },
  ],
};
/** Compares what both make of a document for a file that said `original`, while each look at the clock takes `ms`. */
async function compare(content, format, original, ms = 0) {
  const path = `notes.${format}`;
  pace = ms;
  let wanted;
  try {
    wanted = await githubText({ content }, path, original);
  } catch (error) {
    if (!error.ruleId) throw error;
    wanted = NOT_MARKDOWN;
  }
  const found = fast.text(JSON.stringify(content), path, original ?? null);
  pace = 0;
  assert.equal(found, wanted, JSON.stringify({ format, original, content }));
  return wanted;
}

/** All lists of nodes in a document, and all its texts. */
function partsOf(node, lists = [], texts = []) {
  if (node.text) texts.push(node);
  if (node.content) lists.push(node.content);
  for (const child of node.content ?? []) partsOf(child, lists, texts);
  return { lists, texts };
}
const WORDS = [
  'a',
  'new',
  'é😀',
  '*',
  '{',
  '<b>',
  ' ',
  '\n',
  '',
  'Two words',
  '_',
  '[x]',
  '\\',
  '#',
];
/** Changes some words or blocks of a document, as people do. */
function edited(c, doc, others) {
  const next = structuredClone(doc);
  for (let n = 1 + c.below(c.pick([1, 2, 6])); n > 0; n--) {
    const { lists, texts } = partsOf(next);
    const blocks = next.content;
    const at = c.below(blocks.length);
    const way = c.below(9);
    if (way < 4 && texts.length) {
      const own = c.pick(texts);
      const from = c.below(own.text.length);
      const text =
        own.text.slice(0, from) +
        c.pick(WORDS) +
        own.text.slice(from + c.below(4));
      // Words can't be empty, and half a character isn't one.
      if (text && text.isWellFormed()) own.text = text;
    } else if (way === 4) blocks.splice(at, 1 + c.below(3));
    else if (way === 5)
      blocks.splice(
        at,
        c.below(2),
        ...c.some(3, () => structuredClone(c.pick(c.pick(others).content)))
      );
    else if (way === 6) blocks.splice(at, 0, structuredClone(c.pick(blocks)));
    else if (way === 7) blocks.push(...blocks.splice(at, 1));
    else if (lists.length) {
      const own = c.pick(lists);
      if (own.length > 1) own.splice(c.below(own.length), 1);
    }
    if (!blocks.length) blocks.push({ type: 'paragraph' });
  }
  return next;
}
/** Another way to write the same ends of lines. */
const endings = (c, text) => {
  const end = c.pick(['\n', '\n', '\r\n', '\r', undefined]);
  return (
    c.pick(['', '', '\ufeff']) +
    text.replace(/\r\n?|\n/g, () => end ?? c.pick(['\n', '\r\n', '\r']))
  );
};

/** A random file with the document that it is, or nothing when it can't be read as one. */
function file(c) {
  const format = c.pick(FORMATS);
  const texts = new Texts(c, format);
  const plain = Array.from({ length: 1 + c.below(8) }, () => texts.any());
  const original = endings(
    c,
    plain
      .join('\n\n')
      .toWellFormed()
      .replace(/[\0\ufeff]/g, '')
  );
  const doc = read(original.replace(/^\ufeff/, ''), format);
  return doc && { format, original, doc };
}

const root = fileURLToPath(new URL('../../..', import.meta.url));
const files = globSync(
  [
    '*.md',
    'apps/docs/**/*.{md,mdx}',
    'node_modules/.pnpm/*/node_modules/{@*/*,*}/*.md',
  ],
  { cwd: root }
)
  .filter((file) => !file.startsWith('apps/docs/node_modules'))
  .map((file) => join(root, file));

test('random texts keep what nobody changed', async () => {
  let kept = 0;
  for (let i = 0; i < 1000; i++) {
    const c = new Chance(seed + i);
    const own = file(c);
    if (!own) continue;
    const { format, original, doc } = own;
    assert.equal(await compare(doc, format, original), original);
    const next = edited(c, doc, c.is(0.2) ? [SAMPLE] : [doc]);
    const text = await compare(next, format, original);
    // Most edits leave some lines alone that the original would write in another way.
    if (text !== original && text !== (await compare(next, format))) kept++;
  }
  if (process.env.SHOW) console.log(`${kept} kept something`);
  assert.ok(kept > 100, `only ${kept} kept something`);
});

test('both write everything anew when the search takes too long', async () => {
  let given = 0;
  for (let i = 0; i < 200; i++) {
    const c = new Chance(seed + 3e6 + i);
    const own = file(c);
    if (!own) continue;
    const next = edited(c, own.doc, [own.doc]);
    const text = await compare(
      next,
      own.format,
      own.original,
      c.pick([30, 101])
    );
    if (text !== (await compare(next, own.format, own.original))) given++;
  }
  if (process.env.SHOW) console.log(`${given} gave up`);
  assert.ok(given > 20, `only ${given} gave up`);
});

test('real files keep what nobody changed', async () => {
  const c = new Chance(seed + 1e6);
  for (let i = 0; i < 50; i++) {
    const text = readFileSync(c.pick(files), 'utf8');
    const format = c.pick(FORMATS);
    const doc = read(text.replace(/^\ufeff/, ''), format);
    if (!doc || text.length > 100_000) continue;
    const original = c.is(0.3) ? endings(c, text.replace(/^\ufeff/, '')) : text;
    for (let n = 0; n < 3; n++)
      await compare(edited(c, doc, [doc]), format, original);
  }
});

test('the whole text of a file can become another', async () => {
  for (let i = 0; i < 400; i++) {
    const c = new Chance(seed + 2e6 + i);
    const format = c.pick(FORMATS);
    const [original, text] = [0, 1].map(() =>
      new Texts(c, format)
        .any()
        .toWellFormed()
        .replace(/[\0\ufeff]/g, '')
    );
    const doc = read(text, format);
    if (doc) await compare(doc, format, original);
  }
});

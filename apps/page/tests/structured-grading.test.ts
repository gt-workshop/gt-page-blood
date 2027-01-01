import assert from 'node:assert/strict';
import test from 'node:test';
import { EditorState } from 'prosemirror-state';
import { parseMarkdown } from '../src/editor/markdown.ts';
import { schema } from '../src/editor/schema.ts';
import { analyze } from '../src/grading/analyze.ts';
import { project } from '../src/grading/document.ts';
import { prepare } from '../src/grading/projection.ts';
import { valueRanges } from '../src/grading/values.ts';
import { readYaml } from '../src/grading/yaml.ts';
import { makeDocument } from '../src/library/documents.ts';
import { markdown } from '../src/library/markdown.ts';
import { defaultSettings } from '../src/library/settings.ts';
import type { Settings } from '../src/grading/document.ts';

// Turn on every check, including the adverbs that are off by default.
const settings: Settings = { ...defaultSettings, disabled: [] };

function check(source: string) {
  const doc = parseMarkdown(source, 'mdx')!;
  const snapshot = project(doc);
  const { issues } = analyze({ snapshot, settings });
  for (const { from, to, text } of issues)
    assert.equal(doc.textBetween(from, to), text);
  const adverbs = issues.filter((issue) => issue.type === 'english.adverb');
  return { doc, text: snapshot.text, adverbs };
}

test('frontmatter checks prose values while preserving keys, comments and source on export', async () => {
  const source = [
    '---',
    'quickly: "🌲 We quickly left." # We quickly left.',
    '応募:',
    "  - 案内: 'Please quickly enter room #3.'",
    '  - 案内: La puerta está abierta.',
    '  - 案内: 入り口で切符をお見せください。',
    '---',
    '',
    'We quickly left.',
    '',
  ].join('\n');
  const { doc, text, adverbs } = check(source.replaceAll('\n', '\r\n'));
  assert.equal(
    text,
    [
      '🌲 We quickly left.',
      'Please quickly enter room #3.',
      'La puerta está abierta.',
      '入り口で切符をお見せください。',
      'We quickly left.',
    ].join('\n')
  );
  assert.deepEqual(
    adverbs.map(({ from }) => from),
    [
      1 + source.indexOf('quickly left.'),
      1 + source.indexOf('quickly enter'),
      doc.child(0).nodeSize + 1 + 'We '.length,
    ]
  );
  assert.equal(
    await markdown(makeDocument('', doc.toJSON()), async () => ''),
    source
  );
});

test('YAML fences include nested prose and block scalars wherever they occur', () => {
  for (const lang of ['yaml', 'YML']) {
    const { text, adverbs } = check(
      [
        'First steps',
        '',
        '> ~~~' + lang + ' title="guide.yml"',
        '> - étape: |-',
        '>     We quickly closed the window.',
        '>     We quickly turned off the lights.',
        '>   suite: >-',
        '>     We quickly left.',
        '> ~~~',
      ].join('\n')
    );
    assert.equal(
      text,
      'First steps\nWe quickly closed the window.\nWe quickly turned off the lights.\nWe quickly left.'
    );
    assert.equal(adverbs.length, 3);
  }
});

test('JSON highlights each nested value at its source offset even after escaped quotes', () => {
  const json = String.raw`{"We quickly left.":["🌲 She said \"go\" and quickly left.",{"x":"We quickly left."}]}`;
  const { doc, adverbs } = check('Intro\n\n~~~json\n' + json + '\n~~~');
  const start = doc.child(0).nodeSize + 1;
  assert.deepEqual(
    adverbs.map(({ from }) => from - start),
    [json.indexOf('quickly', json.indexOf('🌲')), json.lastIndexOf('quickly')]
  );
});

test('keys, machine values and malformed data stay out of the grade', () => {
  for (const source of [
    '---\ntitle: getting-started\nquickly: 2026-01-01\n---',
    '~~~yaml\nWe quickly left.: [false, null, 42, https://example.org/start]\n~~~',
    '~~~json\n{"We quickly left.":[true,null,23,"readonly","start_here"]}\n~~~',
    '---\na: We quickly left.\nb: [\n---',
    '~~~yml\na: We quickly left.\nb: [\n~~~',
    '~~~json\n{"a":"We quickly left.",}\n~~~',
  ]) {
    assert.equal(check(source + '\n\nNext step.').text, 'Next step.', source);
  }
});

test('untagged fences remain readable and source code stays excluded', () => {
  const source =
    '~~~\nWe quickly left.\n~~~\n\n~~~ts\nconst x = "We quickly left.";\n~~~';
  assert.equal(check(source).text, 'We quickly left.');
});

test('JSON handles leading escapes and skips paths, IDs, URLs and versions', () => {
  const json = JSON.stringify([
    '"We quickly left," she said.',
    '\nWe quickly left.',
    'https://example.org/more details',
    'C:\\Program Files\\Useful Tool',
    '../Getting Started/setup.md',
    '2.1.0',
    'getting-started',
    'GT',
  ]);
  const { adverbs, text } = check(
    '~~~JSON title="sample.json"\n' + json + '\n~~~'
  );
  assert.equal(adverbs.length, 2);
  assert.doesNotMatch(text, /example|Files|Started|2\.1|getting|GT/);
});

test('YAML does not expand aliases or treat links in a multiline value as prose', () => {
  const { text } = check(
    '~~~yaml\nx: &label We quickly left.\ny: [*label, *label]\n---\nz: |\n  https://example.org/quickly\n  Other useful notes.\n~~~'
  );
  assert.equal(text, 'We quickly left.\nOther useful notes.');
});

test('only changed blocks need parsing and cached offsets follow nearby edits', () => {
  const doc = parseMarkdown(
    'Intro\n\n~~~yaml\nkey: We quickly left.\n~~~\n\n~~~json\n["We quickly ran."]\n~~~',
    'md'
  )!;
  const initial = prepare(doc);
  assert.ok(initial.blocks);
  assert.deepEqual(
    initial.blocks.map(({ format }) => format),
    ['yaml', 'json']
  );
  const state = EditorState.create({ doc });
  const moved = state.apply(state.tr.insertText('🌲 ', 1));
  // The worker response may arrive after an edit has shifted both blocks.
  initial.remember(initial.blocks.map((block) => valueRanges(block, readYaml)));
  const { snapshot } = prepare(moved.doc);
  assert.ok(snapshot);
  assert.equal(snapshot.text, '🌲 Intro\nWe quickly left.\nWe quickly ran.');
  const { issues } = analyze({ snapshot, settings });
  assert.deepEqual(
    issues
      .filter(({ type }) => type === 'english.adverb')
      .map(({ from, to }) => moved.doc.textBetween(from, to)),
    ['quickly', 'quickly']
  );
  const edited = moved.tr.insertText('!', moved.doc.content.size - 1).doc;
  const changed = prepare(edited);
  assert.ok(changed.blocks);
  assert.deepEqual(changed.blocks, [
    { format: 'json', source: '["We quickly ran."]!' },
  ]);
  changed.remember([[]]);
  assert.equal(prepare(edited).snapshot?.text, '🌲 Intro\nWe quickly left.');
  assert.deepEqual(
    prepare(doc).snapshot?.text,
    'Intro\nWe quickly left.\nWe quickly ran.'
  );
});

test('large dumps and many tiny blocks have bounded work and leave later prose intact', () => {
  const large = schema.node(
    'code_block',
    { info: 'yaml' },
    schema.text('x: ' + 'a'.repeat(300_000))
  );
  const small = schema.node('code_block', { info: 'json' }, schema.text('[]'));
  const last = schema.node(
    'paragraph',
    null,
    schema.text('Check this sentence.')
  );
  const doc = schema.node('doc', null, [
    large,
    ...Array(1000).fill(small),
    last,
  ]);
  const pending = prepare(doc);
  assert.ok(pending.blocks);
  assert.ok(pending.blocks.length <= 256);
  assert.ok(pending.blocks.every(({ source }) => source === '[]'));
  pending.remember([]);
  assert.equal(prepare(doc).snapshot?.text, 'Check this sentence.');
});

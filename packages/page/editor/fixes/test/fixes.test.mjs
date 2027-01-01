// What ChatGPT gets to see of random documents, and what random drafts do to them, beside the original.
import { test } from 'node:test';
import { Chance, seed } from '../../../../doc/test/random.mjs';
import { gradedDocument, prose } from '../../../../grading/test/documents.mjs';
import {
  analyze,
  project,
  schema,
  state,
} from '../../../../grading/test/original.mjs';
import { both } from '../../../../library/test/both.mjs';
import { packages, source } from './source.mjs';

const original = '../../../../../apps/page/src/';
const { fixPassage, fixTransaction } = await import(
  `${original}editor/fixes.ts`
);
const { reviewProblems } = await import(`${original}editor/fixReview.ts`);
const { checkTypes } = await import(`${original}grading/checks.ts`);
const [ask, askNatively] = await both(source, packages);
const TIMES = Number(process.env.TIMES ?? 1);

/** Some of these are so long that not all of a sentence is in sight, or that a sentence is hard to read. */
function someDocument(c) {
  if (c.is(0.4)) return gradedDocument(c);
  const code = () =>
    schema.text(prose(c).slice(0, 9).toWellFormed(), [
      schema.marks.code.create(),
    ]);
  const words = () =>
    schema.text(
      Array.from({ length: 1 + c.below(8) }, () =>
        c.is(0.5) ? prose(c) : prose(c).replace(/[.!?]/g, ',')
      ).join(c.pick([' ', '  ', '\n', '']))
    );
  const lines = Array.from({ length: 1 + c.below(3) }, () =>
    schema.nodes.paragraph.create(
      null,
      Array.from({ length: 1 + c.below(4) }, () =>
        c.is(0.25) ? code() : words()
      )
    )
  );
  return schema.nodes.doc.create(null, lines);
}
const SETTINGS = [
  { target: { hard: 10, veryHard: 14 }, disabled: [] },
  { target: { hard: 4, veryHard: 7 }, disabled: [] },
  {
    target: { hard: 10, veryHard: 14 },
    disabled: ['difficulty.hard', 'english.adverb'],
  },
];
/** A place that no check has found. */
function somewhere(c, doc) {
  const from = c.below(doc.content.size + 1);
  const to = Math.min(doc.content.size, from + c.below(12));
  const text = doc.textBetween(from, to);
  return {
    type: c.pick([...checkTypes, 'custom.mine']),
    from,
    to,
    text: c.is(0.9) ? text : text.slice(1),
  };
}
/** Whether both ends are between two characters. Ours never cuts one in two. */
const isWhole = (doc, { from, to }) =>
  [from, to].every((pos) => {
    const at = doc.resolve(pos);
    const text = at.parent.maybeChild(at.index())?.text ?? '';
    return !/^[\udc00-\udfff]/.test(text.slice(at.textOffset));
  });

test('what ChatGPT sees of a document', (t) => {
  const seen = { passages: 0, refused: 0, 'with a number': 0 };
  for (let i = 0; i < 400 * TIMES; i++) {
    const own = (seed + i * 7919) >>> 0;
    const c = new Chance(own);
    const doc = someDocument(c);
    const { issues } = analyze({
      snapshot: project(doc),
      settings: c.pick(SETTINGS),
    });
    const found = [
      ...issues,
      ...Array.from({ length: 6 }, () => somewhere(c, doc)),
    ]
      .filter((one) => isWhole(doc, one))
      .map(({ type, from, to, text }) => ({ type, from, to, text }));
    const passages = found.map((one) => fixPassage(doc, one) ?? null);
    for (const one of passages) {
      seen[one ? 'passages' : 'refused']++;
      if (one?.sentenceKey !== undefined) seen['with a number']++;
    }
    ask(
      ['cut', JSON.stringify(doc), JSON.stringify(found)],
      passages,
      `SEED=${own}`
    );
  }
  t.diagnostic(JSON.stringify(seen));
});

/** What ChatGPT could write, with or without some of the words around the passage. */
function someDraft(c, { before, text, after }) {
  const words = () =>
    c.pick(['', 'slowly', 'We left', 'it was made', prose(c).slice(0, 40)]);
  const all = before + text + after;
  const from = before.length - c.below(before.length + 1);
  const to = before.length + text.length + c.below(after.length + 1);
  const original = c.is(0.5)
    ? undefined
    : c.is(0.95)
      ? all.slice(from, to).toWellFormed()
      : prose(c);
  const old = original ?? text;
  const pieces = old.split(/(?<= )/);
  const replacement = c.is(0.6)
    ? pieces
        .map((piece) =>
          c.is(0.7)
            ? piece
            : c.is(0.5)
              ? ''
              : `${c.pick(['a', 'the', words()])} `
        )
        .join('')
    : words();
  return {
    replacement: replacement.replace(/[\r\n]/g, ' ').toWellFormed(),
    original,
  };
}
const counts = { fixed: 0, refused: 0, marked: 0 };

test('what a draft does to a document, and what the checks say to it', (t) => {
  for (let i = 0; i < 1200 * TIMES; i++) {
    const own = (seed + i * 7919) >>> 0;
    const c = new Chance(own);
    const doc = someDocument(c);
    const settings = c.pick(SETTINGS);
    const issues = analyze({ snapshot: project(doc), settings }).issues;
    const fitting = issues.filter((one) => fixPassage(doc, one));
    if (!fitting.length) continue;
    const { type, from, to, text } = c.pick(fitting);
    const issue = { type, from, to, text };
    const passage = fixPassage(doc, issue);
    const draft = someDraft(c, passage);
    const now = state.EditorState.create({ doc });
    const tr = fixTransaction(
      now,
      issue,
      passage,
      draft.replacement,
      draft.original
    );
    const problems = tr && reviewProblems(tr, issue, settings);
    counts[tr ? 'fixed' : 'refused']++;
    if (problems?.length) counts.marked++;
    const rules = { ...settings.target, disabled: settings.disabled };
    ask(
      [
        'fix',
        JSON.stringify(doc),
        JSON.stringify(issue),
        JSON.stringify({ ...draft, ...rules }),
      ],
      tr && {
        changes: tr.mapping.maps.flatMap((map) => {
          const found = [];
          map.forEach((...places) => found.push(places));
          return found;
        }),
        doc: tr.doc.toJSON(),
        selection: [tr.selection.from, tr.selection.to],
        problems: problems ?? null,
        undone: true,
      },
      `SEED=${own} ${JSON.stringify(draft)}`
    );
  }
  t.diagnostic(JSON.stringify(counts));
});

test('a native program gives the same answers', askNatively);

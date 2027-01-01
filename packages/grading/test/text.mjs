// Compares the text that is graded with the original's: in blocks of data, in whole documents, and after edits.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Chance, seed } from '../../doc/test/random.mjs';
import { builds } from './demo.mjs';
import {
  gradedDocument,
  hasGuesses,
  isUnspaced,
  json,
  randomEdit,
  someYaml,
  transaction,
} from './documents.mjs';
import { project, projectEdit, readYaml, valueRanges } from './original.mjs';

/** Questions for one build after the other, and TIMES as many when that is set. The native one gets some of them. */
function compare(name, often, make) {
  const count = often * Number(process.env.TIMES ?? 1);
  for (const { name: kind, ask } of builds)
    test(`${name}, ${kind}`, () => {
      const made = Array.from(
        { length: kind === 'fast' ? count : count / 5 },
        (_, i) => {
          const own = (seed + i * 7919) >>> 0;
          return { own, ...make(new Chance(own)) };
        }
      ).filter(({ isGuess }) => kind === 'fast' || !isGuess);
      const answers = ask(made.map(({ question }) => question));
      made.forEach(({ own, question, wanted }, i) =>
        assert.deepEqual(
          answers[i],
          wanted,
          `SEED=${own} ${JSON.stringify(question)}`
        )
      );
    });
}

compare('prose in blocks of data', 3000, (c) => {
  const format = c.pick(['json', 'yaml']);
  const source = format === 'json' ? json(c) : someYaml(c);
  const wanted = valueRanges({ format, source }, readYaml);
  return {
    question: { about: 'prose', format, source },
    wanted,
    isGuess: isUnspaced(source),
  };
});

compare('the text of documents and of their edits', 1000, (c) => {
  let doc = gradedDocument(c);
  let snapshot = project(doc);
  const question = { about: 'text', doc: doc.toJSON(), edits: [] };
  const wanted = [snapshot];
  let isGuess = hasGuesses(doc);
  for (let i = 0; i < 12; i++) {
    const tr = transaction(doc);
    for (let n = c.is(0.8) ? 1 : 1 + c.below(3); n; n--) randomEdit(c, tr);
    question.edits.push(tr.steps.map((step) => step.toJSON()));
    const partial = projectEdit({ doc, snapshot }, tr.doc);
    doc = tr.doc;
    snapshot = partial?.snapshot ?? project(doc);
    wanted.push({ ...snapshot, ...(partial && { edit: partial.edit }) });
    isGuess ||= hasGuesses(doc);
  }
  return { question, wanted, isGuess };
});

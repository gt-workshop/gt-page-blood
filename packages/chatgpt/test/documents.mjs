// Made-up documents for both versions, with what the original's checks find in them, and what ChatGPT could say to that.
import { createRequire } from 'node:module';
import {
  analyze,
  fixPassage,
  projectWith,
  reviewProblems,
  schema,
  textChanges,
} from './original.mjs';
import { below, pick, rarely } from './random.mjs';

const { EditorState } = createRequire(
  new URL('../../../apps/page/package.json', import.meta.url)
)('prosemirror-state');

const sentences = [
  'We quickly left.',
  'They quickly left.',
  'It is a very small bridge.',
  'The bridge was built by the town.',
  'We utilize a pencil.',
  'I think we can perhaps leave.',
  'She really liked the quiet walk.',
  'The team met on Friday.',
  'He carefully read the long letter.',
  'When the village council met on Friday to discuss the construction of a very small bridge over the river that divides the village into two separate neighborhoods, the members decided to ask the county for additional funding.',
];
const paragraph = (text) =>
  text
    ? schema.node('paragraph', null, schema.text(text))
    : schema.node('paragraph');
const someText = (most) =>
  Array.from({ length: 1 + below(most) }, () => pick(sentences)).join(' ');
/** What makes a document so long that each fix needs a click. */
const filler = () =>
  pick([
    schema.node('code_block', null, schema.text('x'.repeat(40_000))),
    paragraph(Array(45).fill('We quickly left.').join(' ')),
  ]);

/** With every check on, also the one for adverbs, which is off by itself. */
const all = { target: { hard: 10, veryHard: 14 }, disabled: [] };
const otherSettings = [
  all,
  { ...all, disabled: ['english.adverb'] },
  { target: { hard: 1, veryHard: 2 }, disabled: [] },
];

/** A document that somebody writes. */
export class Writing {
  settings = all;
  constructor(isLong) {
    this.blocks = Array.from({ length: 1 + below(4) }, () =>
      paragraph(someText(3))
    );
    if (isLong) this.blocks.push(filler());
    this.check();
  }
  /** Lets the original's checks read it. */
  check() {
    this.doc = schema.node('doc', null, this.blocks);
    const snapshot = projectWith(this.doc, () => []);
    this.issues = analyze({ snapshot, settings: this.settings }).issues;
  }
  /** Changes it somewhere. The blocks that stay the same are the same nodes. */
  edit() {
    const next = [...this.blocks];
    const at = below(next.length);
    const text = next[at].textContent;
    const kind = below(8);
    if (kind === 0) next.splice(at, 0, paragraph(someText(2)));
    else if (kind === 1 && next.length > 1) next.splice(at, 1);
    else if (kind === 2) next.push(next.splice(at, 1)[0]);
    else if (kind === 3) next[at] = paragraph(pick(sentences) + ' ' + text);
    else if (kind === 4) next[at] = paragraph(text + ' ' + pick(sentences));
    else if (kind === 5) next[at] = paragraph(text.replace(/\w+/, 'Perhaps'));
    else if (kind === 6) next[at] = paragraph(text.replace(/ \S+$/, ''));
    else next[at] = paragraph(text + 's');
    this.blocks = next;
  }
  /** Checks it in another way. */
  adjust() {
    this.settings = pick(otherSettings);
  }
  /** Takes some of the comments away. */
  dismiss() {
    this.issues = this.issues.filter(() => below(6));
  }
}

export const rulesOf = ({ target, disabled }) => ({ ...target, disabled });

/** The document on the screen, as our editor tells about it. */
export class Screen {
  #numbers = new WeakMap();
  #paragraphs = 0;
  #versions = 0;
  #numberOf(node) {
    if (!this.#numbers.has(node))
      this.#numbers.set(node, (this.#paragraphs += 1));
    return this.#numbers.get(node);
  }
  show({ doc, issues, settings }) {
    if (doc !== this.doc) this.#versions += 1;
    Object.assign(this, { doc, issues, settings });
  }
  close() {
    this.doc = undefined;
  }
  report() {
    const { doc, issues, settings } = this;
    const marks = issues.flatMap((issue, id) => {
      const found = fixPassage(doc, issue);
      if (!found) return [];
      const { type: check, sentenceKey: sentence, ...passage } = found;
      const { parent, parentOffset: at } = doc.resolve(issue.from);
      const paragraph = this.#numberOf(parent);
      return [{ id, passage: { ...passage, check, sentence }, paragraph, at }];
    });
    const size = doc.content.size;
    return { version: this.#versions, size, rules: rulesOf(settings), marks };
  }
  /** What comes of trying edits in the document. */
  tryOut = (trials) => trials.map((trial) => this.#tryOut(trial));
  #tryOut({ mark, edit }) {
    const { doc, settings } = this;
    const issue = this.issues[mark];
    const from = issue.from - edit.before;
    const to = issue.to + edit.after;
    const { tr } = EditorState.create({ doc });
    const text = doc.textBetween(from, to);
    if (!edit.replacement) tr.delete(from, to);
    else
      for (const { at, end, ...old } of textChanges(
        text,
        edit.replacement
      ).reverse())
        tr.insertText(
          edit.replacement.slice(at, end),
          from + old.from,
          from + old.to
        );
    return reviewProblems(tr, issue, settings);
  }
}

/** A draft that ChatGPT could write for a passage, or a quote that doesn't fit. */
export function someDraft({ text, before, after }) {
  const word = pick(['', '', 'slowly', 'now', 'small', 'We left', 'was made']);
  const source = before + text + after;
  const from = before.length - (before.match(/\S* ?$/)?.[0].length ?? 0);
  const to = before.length + text.length + after.match(/^ ?\S*/)[0].length;
  const quote = rarely(8, source.slice(from, to), [source, before, 'nowhere']);
  if (below(3) && word !== text) return { replacement: word };
  return { replacement: word || 'so', original: quote || text };
}

/** What the original shows beside a mark, in the words of ours. An error comes with its text. */
export function cardOf(fix) {
  if (!fix) return undefined;
  if ('manual' in fix) return 'Manual';
  if ('queued' in fix) return 'Queued';
  if ('error' in fix) return { error: fix.error };
  if ('replacement' in fix) return fix.replacement === null ? 'Nothing' : fix;
  if (fix.saved) return 'looks it up';
  return fix.waiting ? 'Waiting' : fix.reviewing ? 'Reviewing' : 'Drafting';
}

// Whether the cursor is at the edge of its text, in our view alone: the original is wrong about that in Firefox.
import { EditorState, TextSelection } from 'prosemirror-state';
import { schema } from 'app/editor/schema.ts';
import { randomWords } from './draw.mjs';
import { Ours } from './ours.mjs';

const paragraph = (text) => schema.node('paragraph', null, [schema.text(text)]);
/** How many letters are before the second paragraph starts. */
const START = 'before'.length + 3;

/** In a paragraph of several lines, the cursor is only at the edge at both ends, and not where a line wraps. */
export function edges(c, root, story) {
  const text = `${randomWords(c, 60)}.`;
  story.push({ text });
  const doc = schema.node(
    'doc',
    null,
    ['before', text, 'after'].map(paragraph)
  );
  root.style.width = `${300 + c.below(400)}px`;
  const view = new Ours(root, doc);
  // Lines wrap behind spaces.
  const places = Array.from(text.matchAll(/ /g), ({ index }) => index + 1);
  for (let i = 0; i < 20; i++) {
    const at = c.is(0.2) ? c.pick([0, text.length]) : c.pick(places);
    const { tr } = EditorState.create({ doc });
    view.make(tr.setSelection(TextSelection.create(doc, START + at)), []);
    view.focus();
    for (const [way, edge] of [
      ['Backward', 0],
      ['Forward', text.length],
    ])
      if (view.isAtEdge(way) !== (at === edge))
        throw new Error(`Whether the cursor leaves the text ${way} at ${at}`);
  }
  view.destroy();
}

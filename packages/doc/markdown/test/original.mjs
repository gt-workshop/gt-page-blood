// The original's functions, with their answers in the form that ours give.
import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const app = realpathSync(
  fileURLToPath(new URL('../../../../apps/page', import.meta.url))
);
const load = (path) => import(pathToFileURL(join(app, path)).href);
export const { schema } = await load('src/editor/schema.ts');
const { parseMarkdown, upgradeJsx } = await load('src/editor/markdown.ts');
const { serializeMarkdown } = await load('src/editor/serializeMarkdown.ts');
const { readProps, tagAttributes } = await load('src/editor/mdxProps.ts');
const mdxDocs = await load('src/editor/mdxDocs.ts');
const mdxTabs = await load('src/editor/mdxTabs.ts');
const mdxEdit = await load('src/editor/mdxEdit.ts');
const page = await load('src/editor/pageDocument.ts');
const { editorErrors } = await load('src/editor/errors.ts');
const { userMessage } = await load('src/editor/locale.ts');
// The same module that the app's own files load.
export const state = await load('node_modules/prosemirror-state/dist/index.js');
const { AllSelection, EditorState, NodeSelection, TextSelection } = state;

/**
 * A text without the byte order mark at its start. The original's parser takes one off and counts places without it, and
 * then the original cuts source a letter too early. A second mark is a letter like any other. The parser would take that
 * one too, so another letter of its kind, [[SECOND_MARK]], stands for it.
 */
const withoutMark = (text) =>
  text.replace(/^\ufeff/, '').replace(/^\ufeff/, SECOND_MARK);
export const SECOND_MARK = '\u3000';

/** A document as JSON, or the line and the column of a mistake, or nothing. */
export function read(text, way) {
  let doc;
  try {
    doc = parseMarkdown(withoutMark(text), way);
  } catch (error) {
    if (!error.ruleId) throw error;
    const [, line, column] =
      /\((\d+):(\d+)-\d+:\d+\)$/.exec(error.message) ?? [];
    return {
      line: error.line ?? Number(line),
      column: error.column ?? Number(column),
    };
  }
  doc?.check();
  return doc ? doc.toJSON() : null;
}
/** Where the blocks of a file are, which the original finds out to write an edit back into the file. */
export function places(text, way) {
  const mark = text.startsWith('\ufeff') ? 1 : 0;
  const starts = [mark];
  for (const end of text.matchAll(/\r\n?|\n/g))
    starts.push(end.index + end[0].length);
  const places = [];
  const placeOf = ({ line, column }) => starts[line - 1] + column - 1;
  try {
    parseMarkdown(withoutMark(text), way, ({ start, end }) =>
      places.push([placeOf({ ...start, column: 1 }), placeOf(end)])
    );
  } catch (error) {
    if (!error.ruleId) throw error;
    return null;
  }
  return places;
}
/** A node that is given as JSON, written as Markdown. */
export const write = (node, form, landscape) =>
  serializeMarkdown(schema.nodeFromJSON(node), form, landscape || undefined);

const nodeOf = (json) => schema.nodeFromJSON(json);
const jsonOf = (node) => node?.toJSON() ?? null;

/** A document with its old source made into elements, or nothing when it stays the same one. */
export function upgrade(json) {
  const doc = nodeOf(json);
  const next = upgradeJsx(doc);
  return next === doc ? null : next.toJSON();
}

/** The attributes of an element, and the values of some of them. */
export function props(json, names) {
  const node = nodeOf(json);
  const all = tagAttributes(node)?.map(
    (given) => given && { ...given, value: given.value ?? null }
  );
  const own = readProps(node);
  return (
    all && [
      all.map((given) => given ?? null),
      names.split(' ').map((name) => own[name] ?? null),
    ]
  );
}
export function docsBlock(json, source) {
  const block = mdxDocs.docsBlock(nodeOf(json), source);
  if (!block) return null;
  // Groups and videos have a place of their own to drag them by.
  const { gutter: _, ...rest } = block;
  return JSON.parse(JSON.stringify(rest));
}
export const editItem = (json, part, text) =>
  mdxDocs.editItem(nodeOf(json), text, part);

export const tabs = (json) => mdxTabs.tabs(nodeOf(json)) ?? null;
export const renameTab = (json, index, label) =>
  jsonOf(mdxTabs.renameTab(nodeOf(json), index, label));
export const addTab = (json, label) =>
  jsonOf(mdxTabs.addTab(nodeOf(json), label));
export const removeTab = (json, index) =>
  jsonOf(mdxTabs.removeTab(nodeOf(json), index));
export const { tabScrollDelta } = mdxTabs;

/** Selections are texts such as `text 3 5`, `node 4` and `all`. */
export const selectionText = (selection) =>
  selection instanceof AllSelection
    ? 'all'
    : selection instanceof NodeSelection
      ? `node ${selection.anchor}`
      : `text ${selection.anchor} ${selection.head}`;
function selectionOf(doc, text) {
  const [kind, anchor, head] = text.split(' ');
  if (kind === 'all') return new AllSelection(doc);
  if (kind === 'node') return NodeSelection.create(doc, Number(anchor));
  return TextSelection.create(doc, Number(anchor), Number(head));
}
function stateOf(json, selection) {
  const doc = nodeOf(json);
  return EditorState.create({ doc, selection: selectionOf(doc, selection) });
}
/** An edit as a list: the document after it, what is selected then, and whether it scrolls and is undone by itself. */
const editOf = (tr) => [
  tr.doc.toJSON(),
  selectionText(tr.selection),
  tr.scrolledIntoView,
  // The history has a key for it that it doesn't export.
  Object.keys(tr.meta).some((key) => key.startsWith('closeHistory')),
];

export function closeTab(json, selection, pos, index, active) {
  const before = stateOf(json, selection);
  const closed = mdxTabs.removeTabTransaction(before, pos, index, active);
  return closed ? [editOf(closed.tr), closed.active] : null;
}

const targetAt = (doc, pos) =>
  pos === undefined ? undefined : { node: doc.nodeAt(pos), pos };
export const targetSource = (json, pos) =>
  mdxEdit.targetSource(targetAt(nodeOf(json), pos));
export const templates = [mdxEdit.tabsTemplate(), mdxEdit.targetSource()];
/** An edit, or the text of an error. */
export function editSource(json, selection, pos, source, isDocument) {
  const before = stateOf(json, selection);
  const request = { state: before, target: targetAt(before.doc, pos) };
  try {
    return editOf(mdxEdit.sourceEdit(before, request, source, isDocument));
  } catch (error) {
    return userMessage(error, editorErrors.mdx);
  }
}
export function renderLine(json, selection, pos) {
  const before = stateOf(json, selection);
  let edit = null;
  const dispatch = (tr) => {
    edit = editOf(tr);
  };
  const target = targetAt(before.doc, pos);
  mdxEdit.renderLine({ state: before, dispatch }, target);
  return edit;
}

export const selectedImages = (json, selection) =>
  page
    .selectedImages(stateOf(json, selection))
    .find()
    .map(({ from }) => from);
export const isBlankPage = (json) => page.isBlankPage(json);

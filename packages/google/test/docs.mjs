// A small Google Docs: it holds tabs, writes them as the real one does, with the same indexes, and carries out changes.
// A tab is a list with one entry for each of Google's indexes: a unit of text, the line break that ends a paragraph and
// knows its style, an object, or where a table, a row or a cell starts.

const WORDS = [
  'a',
  'b',
  ' ',
  'word',
  'two words',
  'é',
  '🦊',
  '漢字',
  'e\u0301',
  '.',
];
const GLYPHS = {
  NUMBERED_DECIMAL_ALPHA_ROMAN: 'DECIMAL',
  BULLET_DISC_CIRCLE_SQUARE: undefined,
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const STYLE = {
  bold: true,
  italic: true,
  underline: true,
  strikethrough: true,
};

const randomStyle = (c) => {
  const style = {};
  for (const key of Object.keys(STYLE)) if (c.is(0.15)) style[key] = true;
  if (c.is(0.1))
    style.fontSize = { magnitude: c.pick([8, 11, 13.5]), unit: 'PT' };
  if (c.is(0.1)) style.link = { url: c.pick(['https://a.b', 'https://c.d']) };
  // GT Page doesn't know about colors.
  if (c.is(0.1)) style.foregroundColor = { color: {} };
  return style;
};

export class Docs {
  /** `odd` is how much there is of what can't be edited, such as suggestions, comments and objects. */
  constructor(c, { odd = 0.05, tabs = 1, blocks = 1 + c.below(6) } = {}) {
    this.c = c;
    this.odd = odd;
    this.title = 'Notebook';
    this.version = 1;
    this.lists = { one: 'DECIMAL', two: undefined };
    this.tabs = Array.from({ length: tabs }, (_, i) => ({
      id: 't.' + i,
      units: [{ section: true }, ...this.blocks(blocks), ...this.paragraph()],
    }));
  }
  get revision() {
    return 'r' + this.version;
  }

  // Random content.

  run() {
    const { c } = this;
    const style = c.is(0.5) ? {} : randomStyle(c);
    const extra = {};
    if (c.is(this.odd)) extra.suggestedInsertionIds = ['s1'];
    if (c.is(this.odd)) extra.anchor = c.pick(['k1', 'k2']);
    return Array.from({ length: c.below(4) }, () => c.pick(WORDS))
      .join('')
      .split('')
      .map((text) => ({ text, style, ...extra }));
  }
  paragraph() {
    const { c } = this;
    const units = Array.from({ length: c.below(4) }, () =>
      c.is(this.odd) ? [{ object: { pageBreak: {} } }] : this.run()
    ).flat();
    const end = {
      end: true,
      style: units.at(-1)?.style ?? {},
      name: c.pick([
        'NORMAL_TEXT',
        'NORMAL_TEXT',
        'NORMAL_TEXT',
        'TITLE',
        'HEADING_2',
      ]),
    };
    if (c.is(0.3))
      end.bullet = {
        listId: c.pick(['one', 'two']),
        nestingLevel: c.pick([0, 0, 1]),
      };
    return [...units, end];
  }
  blocks(count, depth = 0) {
    return Array.from({ length: count }, () => {
      if (depth > 1 || !this.c.is(0.12)) return this.paragraph();
      const rows = Array.from({ length: 1 + this.c.below(2) }, () => [
        { row: true },
        ...Array.from({ length: 1 + this.c.below(2) }, () => [
          { cell: {} },
          ...this.blocks(this.c.below(2), depth + 1),
          ...this.paragraph(),
        ]).flat(),
      ]);
      return [
        { table: true },
        ...rows.flat(),
        { tableEnd: true },
        ...this.paragraph(),
      ];
    }).flat();
  }

  // What the server answers.

  /** Blocks from an index up to where the cell or the tab ends. */
  write(units, from) {
    const content = [];
    let at = from;
    let start = from;
    while (at < units.length) {
      const unit = units[at];
      if (unit.row || unit.cell || unit.tableEnd) break;
      if (unit.section) {
        content.push({ endIndex: 1, sectionBreak: {} });
        start = ++at;
      } else if (unit.table) {
        const table = { tableRows: [] };
        at += 1;
        while (!units[at].tableEnd) {
          if (units[at].row) {
            table.tableRows.push({ tableCells: [] });
            at += 1;
            continue;
          }
          const inner = this.write(units, at + 1);
          table.tableRows
            .at(-1)
            .tableCells.push({ content: inner.content, tableCellStyle: {} });
          at = inner.at;
        }
        at += 1;
        content.push({ startIndex: start, endIndex: at, table });
        start = at;
      } else {
        at += 1;
        if (!unit.end) continue;
        content.push({
          startIndex: start,
          endIndex: at,
          paragraph: this.writeParagraph(units.slice(start, at), start),
        });
        start = at;
      }
    }
    return { content, at };
  }
  writeParagraph(units, start) {
    const elements = [];
    units.forEach((unit, i) => {
      const last = elements.at(-1);
      const text = unit.end ? '\n' : unit.text;
      if (unit.object)
        elements.push({
          startIndex: start + i,
          endIndex: start + i + 1,
          ...unit.object,
        });
      else if (
        last?.textRun &&
        same(last.textRun.textStyle, unit.style) &&
        same(last.textRun.suggestedInsertionIds, unit.suggestedInsertionIds)
      ) {
        last.textRun.content += text;
        last.endIndex += 1;
      } else
        elements.push({
          startIndex: start + i,
          endIndex: start + i + 1,
          textRun: {
            content: text,
            textStyle: unit.style,
            suggestedInsertionIds: unit.suggestedInsertionIds,
          },
        });
    });
    const { name, bullet } = units.at(-1);
    return { elements, paragraphStyle: { namedStyleType: name }, bullet };
  }
  anchors(units) {
    const anchors = {};
    units.forEach(({ anchor }, i) => {
      if (!anchor) return;
      const ranges = (anchors[anchor] ??= { anchorId: anchor, ranges: [] })
        .ranges;
      if (ranges.at(-1)?.endIndex === i) ranges.at(-1).endIndex += 1;
      else ranges.push({ startIndex: i, endIndex: i + 1 });
    });
    return anchors;
  }
  /** The document as the real one gives it. */
  get() {
    return JSON.parse(
      JSON.stringify({
        documentId: 'book',
        title: this.title,
        revisionId: this.revision,
        suggestionsViewMode: 'SUGGESTIONS_INLINE',
        commentsViewMode: 'COMMENTS_VIEW_MODE_INCLUDED',
        comments: [{ anchorId: 'k1', commentId: 'c1' }],
        tabs: this.tabs.map(({ id, units }) => ({
          tabProperties: { tabId: id, title: id },
          documentTab: {
            body: { content: this.write(units, 0).content },
            lists: Object.fromEntries(
              Object.entries(this.lists).map(([list, glyphType]) => [
                list,
                {
                  listProperties: {
                    nestingLevels: Array.from({ length: 3 }, () => ({
                      glyphType,
                    })),
                  },
                },
              ])
            ),
            commentAnchors: this.anchors(units),
          },
        })),
      })
    );
  }

  // Changes.

  /** Carries out the requests of a batch, as `documents.batchUpdate` does. */
  update(requests) {
    for (const request of requests) {
      const [[name, data]] = Object.entries(request);
      const { tabId } = data.location ?? data.range;
      const tab = this.tabs.find(({ id }) => id === tabId);
      if (!tab) throw new Error('There is no such tab');
      this[name](tab.units, data);
    }
    if (requests.length) this.version += 1;
  }
  /** Where the paragraphs are that a range touches, as the indexes of their ends. */
  ends(units, { startIndex, endIndex }) {
    const ends = [];
    let start = 0;
    units.forEach((unit, i) => {
      if (unit.end && start < endIndex && i >= startIndex) ends.push(i);
      if (!unit.text && !unit.object) start = i + 1;
    });
    if (!ends.length) throw new Error('There is no paragraph');
    return ends;
  }
  insertText(units, { location: { index }, text }) {
    const next = units[index];
    if (!next || !(next.text || next.end || next.object))
      throw new Error('Text has to be in a paragraph');
    // New text looks like the text beside it, which can be on either side.
    const beside = [units[index - 1], next].filter((unit) => unit?.text);
    const style = beside.length ? this.c.pick(beside).style : {};
    const end = units.slice(index).find((unit) => unit.end);
    const added = text
      .split('')
      .map((ch) => (ch === '\n' ? { ...end, style } : { text: ch, style }));
    units.splice(index, 0, ...added);
  }
  deleteContentRange(units, { range: { startIndex, endIndex } }) {
    const gone = units.slice(startIndex, endIndex);
    if (
      !gone.length ||
      gone.some((unit) => !(unit.text || unit.end || unit.object))
    )
      throw new Error('This can’t be deleted');
    const last = units
      .slice(endIndex)
      .findIndex((unit) => !(unit.text || unit.object));
    if (gone.at(-1).end && !units[endIndex + last]?.end)
      throw new Error('The last line break can’t be deleted');
    // Two paragraphs that become one can take the style of either.
    const first = gone.find((unit) => unit.end);
    if (first && this.c.is(0.5))
      units[endIndex + last] = {
        ...units[endIndex + last],
        name: first.name,
        bullet: first.bullet,
      };
    units.splice(startIndex, endIndex - startIndex);
  }
  updateTextStyle(
    units,
    { range: { startIndex, endIndex }, textStyle, fields }
  ) {
    const names = fields.split(',');
    for (let i = startIndex; i < endIndex; i++) {
      if (!(units[i].text || units[i].end))
        throw new Error('Only text has a style');
      const style = { ...units[i].style };
      // Taking a link away can take the look of the text with it.
      if (names.includes('link') && !textStyle.link && this.c.is(0.5))
        for (const key of Object.keys(STYLE)) delete style[key];
      for (const name of names) {
        delete style[name];
        if (textStyle[name]) style[name] = textStyle[name];
      }
      units[i] = { ...units[i], style };
    }
  }
  updateParagraphStyle(units, { range, paragraphStyle }) {
    for (const i of this.ends(units, range))
      units[i] = { ...units[i], name: paragraphStyle.namedStyleType };
  }
  createParagraphBullets(units, { range, bulletPreset }) {
    const ends = this.ends(units, range);
    const before = units
      .slice(0, ends[0])
      .findLast((unit) => unit.end || unit.table || unit.cell || unit.tableEnd);
    const listId = before?.bullet?.listId.startsWith(bulletPreset)
      ? before.bullet.listId
      : bulletPreset + Object.keys(this.lists).length;
    this.lists[listId] = GLYPHS[bulletPreset];
    for (const i of ends)
      units[i] = { ...units[i], bullet: { listId, nestingLevel: 0 } };
  }
  deleteParagraphBullets(units, { range }) {
    for (const i of this.ends(units, range))
      units[i] = { ...units[i], bullet: undefined };
  }
}

/**
 * The lines of a document: what they are, the list that they are in, and their text with its styles. Without `levels`,
 * how deep they are in lists doesn't count: the first item of a list can get into a new one, without those inside it.
 */
export function linesOf(doc, levels = true) {
  const lines = [];
  const visit = (node, list, depth) => {
    if (node.isTextblock)
      lines.push([
        node.type.name,
        node.attrs.level,
        list,
        levels && depth,
        node.content.toJSON(),
      ]);
    else if (node.type.name.startsWith('google_')) {
      lines.push(node.type.name);
      node.forEach((child) => visit(child, '', 0));
    } else if (node.type.name.endsWith('_list'))
      node.forEach((item) =>
        item.forEach((child) => visit(child, node.type.name, depth + 1))
      );
    else node.forEach((child) => visit(child, list, depth));
  };
  visit(doc, '', 0);
  return JSON.parse(JSON.stringify(lines));
}

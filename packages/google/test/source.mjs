// Random documents as Google writes them, with everything that it can put into one, and damaged ones.

const WORDS = [
  'a',
  'b',
  'word ',
  ' ',
  'two words',
  'é',
  '漢字',
  '🦊',
  '👩‍🚀',
  'e\u0301',
  '\v',
  '\uE907',
  '\t',
  '',
  'x\ny',
];
const LINKS = [
  'https://a.b',
  'HTTP://A.B/é',
  'mailto:me@a.b',
  'javascript:x',
  '#h',
  'https',
  '',
];
const IMAGES = [
  'https://lh3.googleusercontent.com/a',
  'https://googleusercontent.com/b?c=d',
  'HTTPS://LH3.GoogleUserContent.com/a',
  'https://googleusercontent.com.example.org/c',
  'https://me@lh3.googleusercontent.com/d',
  'https://lh3.googleusercontent.com:8443/e',
  'http://lh3.googleusercontent.com/f',
  'https://xgoogleusercontent.com/g',
  'not an address',
  '',
];
const IDS = ['one', 'two', 'three'];
const GLYPHS = [
  'DECIMAL',
  'ZERO_DECIMAL',
  'UPPER_ALPHA',
  'ALPHA',
  'UPPER_ROMAN',
  'ROMAN',
  'NONE',
  undefined,
];

const some = (c, share, make) => (c.is(share) ? make() : undefined);
const ids = (c) =>
  Array.from({ length: c.below(3) }, () => c.pick([...IDS, '']));
const size = (c) => ({
  magnitude: c.pick([1, 8, 11, 13.5, 72, 0.2, 0, -3, 900, 1e9, '12']),
  unit: c.pick(['PT', 'PT', 'PX']),
});

const style = (c) => ({
  bold: some(c, 0.3, () => c.is(0.9)),
  italic: some(c, 0.2, () => true),
  underline: some(c, 0.2, () => true),
  strikethrough: some(c, 0.2, () => true),
  fontSize: some(c, 0.3, () => size(c)),
  link: some(c, 0.2, () => ({ url: c.pick(LINKS) })),
  foregroundColor: some(c, 0.1, () => ({})),
});
const suggestions = (c) => ({
  suggestedInsertionIds: some(c, 0.08, () => ids(c)),
  suggestedDeletionIds: some(c, 0.08, () => ids(c)),
  suggestedTextStyleChanges: some(c, 0.05, () => c.pick([{}, { s: {} }])),
});
const OBJECTS = {
  inlineObjectElement: (c) => ({ inlineObjectId: c.pick(IDS) }),
  person: (c) => ({
    personId: 'p',
    personProperties: c.pick([{ name: 'Ada' }, { email: 'ada@a.b' }, {}]),
  }),
  richLink: (c) => ({
    richLinkId: 'r',
    richLinkProperties: c.pick([{ title: 'Plan' }, {}]),
  }),
  dateElement: (c) => ({
    dateId: 'd',
    dateElementProperties: c.pick([{ displayText: 'May 1' }, {}]),
  }),
  dropdown: (c) => ({
    dropdownId: 'o',
    dropdownProperties: c.pick([{ displayValue: 'Done' }, {}]),
  }),
  footnoteReference: (c) => ({
    footnoteId: c.pick(IDS),
    footnoteNumber: c.pick(['1', '2', '']),
  }),
  pageBreak: () => ({}),
  columnBreak: () => ({}),
  equation: () => ({}),
  horizontalRule: () => ({}),
  autoText: () => ({ type: 'PAGE_NUMBER' }),
};

/** Blocks from an index on. Google counts one more for each table, row and cell. */
class Blocks {
  constructor(c, at, harm) {
    Object.assign(this, { c, at, harm });
  }
  index(value) {
    return this.c.is(this.harm)
      ? this.c.pick([value + 1, 0, undefined, '7', value - 1])
      : value;
  }
  element(last) {
    const { c } = this;
    const startIndex = this.at;
    const name = !last && c.is(0.12) ? c.pick(Object.keys(OBJECTS)) : 'textRun';
    const data = { ...suggestions(c), textStyle: some(c, 0.5, () => style(c)) };
    if (name === 'textRun') {
      data.content =
        Array.from({ length: c.below(4) }, () => c.pick(WORDS)).join('') +
        (last ? '\n' : '');
      this.at += data.content.length;
    } else {
      Object.assign(data, OBJECTS[name](c));
      this.at += 1;
    }
    const element = { [name]: data };
    if (c.is(0.9)) element.startIndex = this.index(startIndex);
    if (c.is(0.9)) element.endIndex = this.index(this.at);
    return element;
  }
  paragraph() {
    const { c } = this;
    const startIndex = this.at;
    const count = 1 + c.below(4);
    const elements = Array.from({ length: count }, (_, i) =>
      this.element(i === count - 1 && !c.is(this.harm))
    );
    const paragraph = {
      elements,
      paragraphStyle: some(c, 0.7, () => ({
        namedStyleType: c.pick([
          'NORMAL_TEXT',
          'TITLE',
          'SUBTITLE',
          'HEADING_1',
          'HEADING_6',
          'HEADING_7',
        ]),
      })),
      bullet: some(c, 0.35, () => ({
        listId: c.pick(IDS),
        nestingLevel: c.pick([undefined, 0, 0, 1, 2]),
      })),
      positionedObjectIds: some(c, 0.04, () => ids(c)),
      suggestedParagraphStyleChanges: some(c, 0.04, () => ({ s: {} })),
    };
    return {
      startIndex: this.index(startIndex),
      endIndex: this.index(this.at),
      paragraph,
    };
  }
  table(depth) {
    const { c } = this;
    const startIndex = this.at++;
    const tableRows = Array.from(
      { length: c.is(this.harm) ? 0 : 1 + c.below(3) },
      () => {
        this.at += 1;
        const tableCells = Array.from({ length: c.below(4) }, () => {
          this.at += 1;
          const tableCellStyle = some(c, 0.5, () => ({
            columnSpan: c.pick([1, 2, undefined]),
            rowSpan: c.pick([1, 3]),
          }));
          return {
            content: some(c, 0.95, () =>
              this.blocks(1 + c.below(2), depth + 1)
            ),
            tableCellStyle,
            suggestedInsertionIds: some(c, 0.05, () => ids(c)),
          };
        });
        return {
          tableCells,
          suggestedDeletionIds: some(c, 0.05, () => ids(c)),
        };
      }
    );
    this.at += 1;
    return {
      startIndex,
      endIndex: this.at,
      table: { tableRows, suggestedInsertionIds: some(c, 0.05, () => ids(c)) },
    };
  }
  blocks(count, depth = 0) {
    const { c } = this;
    return Array.from({ length: count }, () => {
      if (depth < 3 && c.is(0.1)) return this.table(depth);
      if (c.is(0.03)) return { sectionBreak: {} };
      if (depth < 3 && c.is(0.03))
        return {
          tableOfContents: {
            content: some(c, 0.9, () => this.blocks(c.below(3), depth + 1)),
          },
        };
      return this.paragraph();
    });
  }
}

const picture = (c) => ({
  embeddedObject: some(c, 0.95, () => ({
    title: c.pick([undefined, 'Title']),
    description: c.pick([undefined, '', 'A map']),
    imageProperties: some(c, 0.8, () => ({ contentUri: c.pick(IMAGES) })),
    size: some(c, 0.8, () => ({
      width: some(c, 0.9, () => size(c)),
      height: size(c),
    })),
  })),
});
const keyed = (c, make) =>
  Object.fromEntries(IDS.filter(() => c.is(0.7)).map((id) => [id, make()]));
const section = (c, harm) => ({
  content: some(c, 0.9, () => new Blocks(c, 0, harm).blocks(c.below(3))),
});

function documentTab(c, harm, tabId) {
  const blocks = new Blocks(c, 1, harm);
  const content = [
    { endIndex: 1, sectionBreak: {} },
    ...blocks.blocks(1 + c.below(6)),
  ];
  const range = () => {
    const startIndex = c.below(blocks.at);
    return {
      startIndex,
      endIndex: startIndex + c.below(8) - c.below(2),
      segmentId: some(c, 0.05, () => 'header'),
      tabId: some(c, 0.3, () => c.pick([tabId, tabId, 'other'])),
    };
  };
  return {
    body: { content },
    lists: keyed(c, () => ({
      listProperties: {
        nestingLevels: Array.from({ length: c.below(4) }, () => ({
          glyphType: c.pick(GLYPHS),
          startNumber: c.pick([undefined, 0, 1, 4, 2.5]),
        })),
      },
    })),
    inlineObjects: keyed(c, () => ({ inlineObjectProperties: picture(c) })),
    positionedObjects: keyed(c, () => ({
      positionedObjectProperties: picture(c),
    })),
    commentAnchors: some(c, 0.5, () =>
      keyed(c, () => ({
        anchorId: some(c, 0.3, () => c.pick(IDS)),
        ranges: Array.from({ length: c.below(3) }, range),
      }))
    ),
    headers: some(c, 0.3, () => keyed(c, () => section(c, harm))),
    footers: some(c, 0.3, () => keyed(c, () => section(c, harm))),
    footnotes: some(c, 0.4, () => keyed(c, () => section(c, harm))),
  };
}
function tab(c, harm, depth = 0) {
  const tabId = c.is(harm / 2) ? c.pick(['', 'same']) : 't.' + c.below(1e9);
  return {
    tabProperties: { tabId, title: c.pick(['Notes', '', undefined]) },
    documentTab: documentTab(c, harm, tabId),
    childTabs: depth < 2 && c.is(0.2) ? [tab(c, harm, depth + 1)] : undefined,
  };
}

// What is never damaged, because it makes no difference that matters which nonsense is in its place.
const WHOLE = ['tabId', 'segmentId', 'sectionBreak'];

/** Puts something else in a random place, as no server should. */
function damage(c, value) {
  let at = value;
  for (;;) {
    const keys = Object.keys(at);
    if (!keys.length) return;
    const key = c.pick(keys);
    if (WHOLE.includes(key)) return;
    if (at[key] && typeof at[key] === 'object' && !c.is(0.15)) {
      at = at[key];
      continue;
    }
    at[key] = c.pick([null, 7, '', 'text', [], {}, [null], true, { a: 1 }]);
    return;
  }
}

/** A document as Google's server gives it. */
export function randomSource(c) {
  const harm = c.pick([0, 0, 0, 0.03]);
  const source = {
    documentId: 'book',
    title: c.pick(['Notebook', '', undefined]),
    revisionId: c.pick(['r1', 'r1', '', undefined]),
    suggestionsViewMode: c.pick([
      undefined,
      'SUGGESTIONS_INLINE',
      'SUGGESTIONS_INLINE',
      'PREVIEW_WITHOUT_SUGGESTIONS',
    ]),
    comments: some(c, 0.6, () =>
      Array.from({ length: c.below(5) }, (_, i) => ({
        anchorId: c.pick([...IDS, '']),
        commentId: 'c' + i,
        status: c.pick([undefined, 'OPEN', 'RESOLVED']),
      }))
    ),
    ...(c.is(0.1)
      ? documentTab(c, harm, '')
      : { tabs: Array.from({ length: 1 + c.below(2) }, () => tab(c, harm)) }),
  };
  const plain = JSON.parse(JSON.stringify(source));
  if (c.is(0.2)) damage(c, plain);
  return plain;
}

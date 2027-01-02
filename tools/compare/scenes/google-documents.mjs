// Google documents: opening them by a link, and everything that the editor shows of them.
import { few, png } from '../documents.mjs';
import {
  AT,
  byLink,
  chip,
  connect,
  file,
  grid,
  json,
  line,
  link,
  refusal,
  run,
  section,
  tab,
} from '../google.mjs';

export const covers = [
  'library/googleRead.ts',
  'library/googleUrl.ts',
  'library/googleSession.ts',
  'library/googleClient.ts',
  'workspace/GoogleDocs.tsx',
  'editor/linked.ts',
];

const stored = { documents: few() };
const rivers = file('river', 'Rivers', [
  line('Rivers', { style: 'HEADING_1' }),
  line('The river was high in March.'),
  line('The boats stayed in.'),
]);
const google = { files: [rivers] };
const address = link('river');

const to = (text, url, style = {}) => run(text, { link: { url }, ...style });
/** Links of all kinds in a document that can only be read, some of them out of sight. */
const places = file(
  'river',
  'Rivers',
  [
    line('Rivers', { style: 'HEADING_1' }),
    line([
      'See ',
      to('the first place', 'https://one.example/'),
      ' and ',
      to('a bo', 'https://two.example/'),
      to('ld', 'https://two.example/', { bold: true }),
      to(' end', 'https://two.example/'),
      '.',
    ]),
    ...Array.from({ length: 50 }, (_, i) =>
      line(`The boats went out in week ${i + 1}.`)
    ),
    grid(
      ['Left', 'Right'],
      [
        [line(['In a cell ', to('there', 'https://three.example/'), '.'])],
        'End',
      ]
    ),
    line([
      'An odd one: ',
      to('above', '#heading=h.1'),
      ', and ',
      to(
        'one that is so long that it does not fit into the rest of this line, and goes on in the next one below it',
        'https://four.example/'
      ),
      '.',
    ]),
    line('The boats stayed in.'),
  ],
  { can: { edit: false, comment: false, rename: false } }
);
/** One with links around what the writing checks find. */
const marked = file(
  'river',
  'Rivers',
  [
    line([
      'The ',
      to('first', 'https://one.example/'),
      ' letter was written by the keeper, and ',
      to('second', 'https://two.example/'),
      ' boats perhaps went out.',
    ]),
    line(['They ', to('came back', 'https://three.example/'), '.']),
  ],
  { can: { edit: false, comment: false, rename: false } }
);

const PHOTO = 'https://lh3.googleusercontent.com/river';
const points = (width, height) => ({
  width: { magnitude: width, unit: 'PT' },
  height: { magnitude: height, unit: 'PT' },
});
const objects = {
  inlineObjects: {
    photo: {
      inlineObjectProperties: {
        embeddedObject: {
          description: 'A boat on the river',
          imageProperties: { contentUri: PHOTO },
          size: points(120, 60),
        },
      },
    },
    elsewhere: {
      inlineObjectProperties: {
        embeddedObject: {
          title: 'A picture from elsewhere',
          imageProperties: { contentUri: 'https://example.com/boat.png' },
        },
      },
    },
    drawing: {
      inlineObjectProperties: {
        embeddedObject: { embeddedDrawingProperties: {} },
      },
    },
  },
};
const photo = { type: 'image/png', text: png(160, 80) };

/** A document with everything that the editor knows of Google's. */
const everything = file('everything', 'Everything', [
  tab(
    't.1',
    'All of it',
    [
      line('A title', { style: 'TITLE' }),
      line('A subtitle', { style: 'SUBTITLE' }),
      ...[1, 2, 3, 4, 5, 6].map((level) =>
        line(`Heading ${level}`, { style: `HEADING_${level}` })
      ),
      line([
        'Plain, ',
        run('bold', { bold: true }),
        ', ',
        run('italic', { italic: true }),
        ', ',
        run('underlined', { underline: true }),
        ', ',
        run('crossed out', { strikethrough: true }),
        ', ',
        run('large', { fontSize: { magnitude: 24, unit: 'PT' } }),
        ', ',
        run('a link', { link: { url: 'https://example.com/boats' } }),
        ' and ',
        run('all at once', {
          bold: true,
          italic: true,
          underline: true,
          strikethrough: true,
          fontSize: { magnitude: 18, unit: 'PT' },
          link: { url: 'https://example.com/all' },
        }),
        '.',
      ]),
      line('A line\vthat is broken.'),
      line(''),
      line('A point', { list: 'bullets', level: 0 }),
      line('A point below it', { list: 'bullets', level: 1 }),
      line('And below that', { list: 'bullets', level: 2 }),
      line('Another point', { list: 'bullets', level: 0 }),
      line('The first step', { list: 'numbers', level: 0 }),
      line('The second step', { list: 'numbers', level: 0 }),
      line('Something between them.'),
      line('The third step', { list: 'numbers', level: 0 }),
      grid(
        ['Name', 'Length', [line('Seen', { style: 'HEADING_3' })]],
        [
          [line([run('Dart', { bold: true })])],
          '75 km',
          [line('In May', { list: 'bullets', level: 0 }), line('In June')],
        ]
      ),
      line([
        'With ',
        chip('person', { personProperties: { name: 'Ada', email: 'a@b.c' } }),
        ', ',
        chip('richLink', { richLinkProperties: { title: 'A map' } }),
        ', ',
        chip('dateElement', {
          dateElementProperties: { displayText: 'May 1, 2026' },
        }),
        ', ',
        chip('dropdown', { dropdownProperties: { displayValue: 'Draft' } }),
        ', ',
        chip('equation'),
        ' and a note',
        chip('footnoteReference', { footnoteId: 'f1', footnoteNumber: '1' }),
        '.',
      ]),
      line([chip('horizontalRule')]),
      line([
        chip('inlineObjectElement', { inlineObjectId: 'photo' }),
        chip('inlineObjectElement', { inlineObjectId: 'elsewhere' }),
        chip('inlineObjectElement', { inlineObjectId: 'drawing' }),
      ]),
      line([
        'The river was ',
        run('very high', {}, { deleted: 's1' }),
        run('high', {}, { inserted: 's1' }),
        ' in March.',
      ]),
      line([chip('pageBreak')]),
      line([chip('columnBreak'), chip('something')]),
    ],
    {
      ...objects,
      headers: { h1: section(line('Rivers of the south')) },
      footers: { b1: section(line('Page one'), line('Not for printing')) },
      footnotes: { f1: section(line('It was seen in May.')) },
    }
  ),
]);

/** Chips and notes for which Google has no text. */
const wordless = file('wordless', 'Wordless', [
  line([
    chip('person', { personProperties: { email: 'a@b.c' } }),
    ', ',
    chip('person', { personProperties: {} }),
    ', ',
    chip('richLink', { richLinkProperties: {} }),
    ', ',
    chip('dateElement', { dateElementProperties: {} }),
    ', ',
    chip('dropdown', { dropdownProperties: {} }),
    ' and ',
    chip('footnoteReference', { footnoteId: 'f1' }),
    '.',
  ]),
]);

const nested = file('parts', 'Parts', [
  tab('t.1', 'Beginning', [line('The first tab.')], {
    children: [
      tab('t.2', 'Below it', [line('The second tab.')], {
        children: [tab('t.3', 'Deep down', [line('The third tab.')])],
      }),
    ],
  }),
  tab('t.4', 'A tab with a name that is much too long for the library', [
    line('The fourth tab.'),
  ]),
  tab('t.5', '', [line('')]),
]);

const refused = {
  ...rivers,
  can: { edit: false, copy: false, comment: false, rename: false },
};
const readOnly = {
  ...rivers,
  can: { ...rivers.can, edit: false, comment: false, rename: false },
};
const menu = ({ click }, title = 'Rivers') =>
  click('button', title, { in: ['banner'] });

/** Google’s own windows, which the website opens. In the app they are in the person’s browser. */
const onWebsite = [
  {
    name: 'a link',
    stored,
    google,
    address,
    async play(person) {
      await person.capture('asks to sign in');
      await person.click('link', 'View in Google Docs');
      await person.hold(AT.consent);
      await connect(person);
      await person.capture('signing in');
      await person.release(AT.consent);
      await person.capture('open');
    },
  },
  {
    name: 'signing in for a link fails',
    stored,
    google,
    address,
    sites: { [AT.consent]: json({ error: 'access_denied' }) },
    async play(person) {
      await connect(person);
      await person.capture('says so');
      person.answer(AT.consent, person.google.sites[AT.consent]);
      await connect(person);
      await person.capture('tried again');
    },
  },
  {
    name: 'a link needs the document to be chosen',
    stored,
    google,
    address,
    async play(person) {
      const files = [AT.docs, AT.drive];
      for (const at of files) person.answer(at, refusal(404));
      await connect(person);
      await person.capture('asks');
      await person.click('button', 'Choose in Google Drive');
      await person.capture('the files');
      await person.click('button', 'Cancel', {
        in: ['dialog', 'Google Drive'],
      });
      await person.capture('none chosen');
      await person.click('button', 'Choose in Google Drive');
      for (const at of files) person.answer(at);
      await person.click('button', 'Rivers', {
        in: ['dialog', 'Google Drive'],
      });
      await person.capture('open');
    },
  },
  {
    name: 'another document than that of the link is chosen',
    stored,
    google,
    address,
    async play(person) {
      for (const at of [AT.docs, AT.drive]) person.answer(at, refusal(403));
      person.answer(AT.files, json([{ id: 'sea', name: 'The sea' }]));
      await connect(person);
      await person.click('button', 'Choose in Google Drive');
      await person.click('button', 'The sea');
      await person.capture();
    },
  },
  {
    name: 'a chosen document may still not be opened',
    stored,
    google,
    address,
    async play(person) {
      for (const at of [AT.docs, AT.drive]) person.answer(at, refusal(403));
      await connect(person);
      await person.click('button', 'Choose in Google Drive');
      await person.click('button', 'Rivers', {
        in: ['dialog', 'Google Drive'],
      });
      await person.capture();
    },
  },
];

const byAddress = [
  {
    name: 'a link is given up',
    stored,
    google,
    address,
    native: {
      differs:
        'the cursor is where it was; a click on the button of a dialog takes it out of the text in Chrome, and what somebody types next goes to the start of the document',
    },
    async play(person) {
      await person.click('button', 'Cancel', { in: ['dialog'] });
      await person.capture();
    },
  },
  {
    name: 'a link without the settings for signing in',
    stored,
    google: false,
    address,
  },
  {
    name: 'a link in another form',
    stored,
    google,
    address:
      '/https://docs.google.com/document/u/1/d/river/view?usp=sharing#heading=h.1',
    async play(person) {
      await connect(person);
      await person.capture();
    },
  },
  {
    name: 'a link to one of its tabs',
    stored,
    google: { files: [nested] },
    address: link('parts', 't.3'),
    async play(person) {
      await connect(person);
      await person.capture();
    },
  },
  {
    name: 'a link to a tab that is not there',
    stored,
    google: { files: [nested] },
    address: link('parts', 't.9'),
    async play(person) {
      await connect(person);
      await person.capture();
    },
  },
  ...Object.entries({
    'a document that cannot be read': [AT.docs, json({ documentId: 'river' })],
    'a file that is not a document': [
      AT.drive,
      json({ mimeType: 'application/pdf' }),
    ],
    'Google does not answer': [AT.docs, { down: true }],
    'Google is out of order': [AT.docs, refusal(503)],
  }).map(([name, [at, answer]]) => ({
    name,
    stored,
    google,
    address,
    sites: { [at]: answer },
    async play(person) {
      await connect(person);
      await person.capture();
    },
  })),
  {
    name: 'a document in the bin',
    stored,
    google: { files: [{ ...rivers, trashed: true }] },
    address,
    async play(person) {
      await connect(person);
      await person.capture();
    },
  },
  {
    name: 'everything in a document',
    size: [1280, 2600],
    stored,
    google: { files: [everything] },
    address: link('everything'),
    sites: { [PHOTO]: photo },
    async play(person) {
      await connect(person);
      await person.capture();
    },
  },
  {
    name: 'chips without a text',
    stored,
    google: { files: [wordless] },
    address: link('wordless'),
    async play(person) {
      await connect(person);
      await person.capture();
    },
  },
  {
    name: 'everything in the dark',
    size: [1280, 2600],
    theme: 'dark',
    stored,
    google: { files: [everything] },
    address: link('everything'),
    sites: { [PHOTO]: photo },
    async play(person) {
      await connect(person);
      await person.capture();
    },
  },
  {
    name: 'everything on a phone',
    phone: true,
    size: [390, 3000],
    stored,
    google: { files: [everything] },
    address: link('everything'),
    sites: { [PHOTO]: photo },
    async play(person) {
      await connect(person);
      await person.capture();
    },
  },
  {
    name: 'a picture that does not load',
    stored,
    google: {
      files: [
        file('photo', 'Photo', [
          tab(
            't.1',
            'Tab 1',
            [
              line([chip('inlineObjectElement', { inlineObjectId: 'photo' })]),
              line('Below it.'),
            ],
            objects
          ),
        ]),
      ],
    },
    address: link('photo'),
    sites: { [PHOTO]: { status: 404 } },
    native: {
      differs:
        'Chrome only pretends to have a sharp screen here, and then makes its blurred sign for a broken image larger',
    },
    async play(person) {
      await connect(person);
      await person.capture();
    },
  },
  {
    name: 'tabs',
    stored,
    google: { files: [nested] },
    address: link('parts'),
    async play(person) {
      await connect(person);
      await person.capture('the first one');
      await person.click('button', 'Deep down');
      await person.capture('the third one');
      await person.press('ArrowDown');
      await person.press('Enter');
      await person.capture('the fourth one with the keyboard');
      await person.click('button', /^Parts · /);
      await person.capture('folded');
      await person.click('button', /^Parts · /);
      await person.click('button', 'Untitled tab');
      await person.capture('one without a name');
    },
  },
  {
    name: 'its menu',
    stored,
    google,
    address,
    async play(person) {
      await connect(person);
      await menu(person);
      await person.capture('open');
      await person.press('End');
      await person.capture('its last row');
      await person.press('ArrowUp');
      await person.capture('the row before it');
      await person.press('Escape');
      await person.capture('closed');
      await menu(person);
      await person.click('button', 'Highlight incoming edits');
      await person.capture('without highlights');
      await menu(person);
      await person.capture('open again');
      await person.click('button', 'View in Google Docs');
      await person.capture('another window');
    },
  },
  {
    name: 'its menu in the dark',
    theme: 'dark',
    stored,
    google,
    address,
    async play(person) {
      await connect(person);
      await menu(person);
      await person.capture();
    },
  },
  {
    name: 'its menu on a phone',
    phone: true,
    stored,
    google,
    address,
    async play(person) {
      await connect(person);
      await menu(person);
      await person.capture();
    },
  },
  {
    name: 'may only be read',
    stored,
    google: { files: [readOnly] },
    address,
    async play(person) {
      await connect(person);
      await person.capture('open');
      await person.clickText('stayed in.', { side: 'end' });
      await person.type(' Wet');
      await person.press('Backspace');
      await person.press('Mod+b');
      await person.capture('typed');
      await person.clickText('stayed in.', { button: 'right' });
      await person.capture('the menu of the text');
      await person.press('Escape');
      await menu(person);
      await person.capture('its menu');
    },
  },
  {
    name: 'a click on selected text that may only be read',
    stored,
    google: { files: [places] },
    address,
    async play(person) {
      await connect(person);
      await person.clickText('An odd one', { times: 2 });
      await person.capture('a word is selected');
      await person.clickText('An odd one');
      await person.capture('a click on it');
      await person.press('Shift+Tab');
      await person.capture('back from there');
      await person.clickText('An odd one');
      await person.capture('another click there');
      await person.press('Shift+Tab');
      await person.capture('back from there again');
      await person.press('Mod+a');
      await person.clickText('stayed in.');
      await person.capture('a click beside all marks');
      await person.clickText('stayed in.');
      await person.capture('another click beside them');
      await person.press('Shift+Tab');
      await person.capture('back from beside them');
    },
  },
  {
    name: 'from a note that a click has chosen, in one that may only be read',
    stored,
    google: { files: [marked] },
    address,
    async play(person) {
      await connect(person);
      await person.clickText('was written');
      await person.press('Shift+Tab');
      await person.capture('back from the first one');
      await person.clickText('perhaps');
      await person.press('Tab');
      await person.capture('on to the second one');
      await person.clickText('letter');
      await person.press('Tab');
      await person.capture('on from beside the marks');
    },
  },
  {
    name: 'links in one that may only be read',
    stored,
    google: { files: [places] },
    address,
    async play(person) {
      await connect(person);
      for (const at of ['the first', 'of two looks', 'in a cell', 'the last']) {
        await person.press('Tab');
        await person.capture(at);
      }
      await person.press('Enter');
      await person.capture('its card');
      await person.press('Escape');
      await person.press('Tab');
      await person.capture('what comes after them');
      await person.press('Shift+Tab');
      await person.press('Mod+a');
      await person.capture('all of the page');
      await person.clickText('stayed in.', { times: 2 });
      await person.press('Shift+Tab');
      await person.capture('from a word on');
      await person.clickText('stayed in.', { times: 2 });
      await person.press('Shift+End');
      await person.capture('up to the end of the page');
      await person.press('Shift+Home');
      await person.capture('from its start');
      await person.clickText('above');
      await person.press('Shift+Tab');
      await person.press('Shift+Tab');
      await person.capture('back to the top');
    },
  },
  {
    name: 'may not be copied',
    stored,
    google: { files: [refused] },
    address,
    async play(person) {
      await connect(person);
      await person.clickText('stayed in.', { times: 2 });
      await person.press('Mod+c');
      await person.capture('copied');
      await person.clickText('stayed in.', { button: 'right' });
      await person.capture('the menu of the text');
      await person.press('Escape');
      await menu(person);
      await person.capture('its menu');
    },
  },
  ...Object.entries({
    'its text is dragged': rivers,
    'its text may not be dragged, as it may not be copied': {
      ...rivers,
      can: { ...rivers.can, copy: false },
    },
  }).map(([name, document]) => ({
    name,
    stored,
    google: { files: [document] },
    address,
    async play(person) {
      await connect(person);
      await person.select(' high');
      await person.drag({ text: 'high' }, { text: 'stayed', side: 'end' });
      await person.capture('let go');
      await person.wait(5000);
      await person.capture('later');
    },
  })),
  ...Object.entries({
    'what is around it is copied': everything,
    'what is around it may not be copied either': {
      ...everything,
      can: refused.can,
    },
  }).map(([name, document]) => ({
    name,
    size: [1280, 2600],
    stored,
    google: { files: [document] },
    address: link('everything'),
    sites: { [PHOTO]: photo },
    async play(person) {
      await connect(person);
      await person.select('Rivers of', 'the south', { within: '.paper' });
      await person.press('Mod+c');
      await person.capture('the header');
      await person.select('It was', 'in May.', { within: '.paper' });
      await person.press('Mod+c');
      await person.capture('a footnote');
    },
  })),
  {
    name: 'is renamed',
    stored,
    google,
    address,
    async play(person) {
      await connect(person);
      await menu(person);
      await person.click('button', 'Rename');
      await person.capture('asks for the name');
      await person.type('The river');
      await person.hold(AT.drive);
      await person.press('Enter');
      await person.capture('on its way');
      await person.release(AT.drive);
      await person.capture('renamed');
    },
  },
  {
    name: 'cannot be renamed',
    stored,
    google,
    address,
    async play(person) {
      await connect(person);
      await menu(person);
      await person.click('button', 'Rename');
      await person.type('The river');
      person.answer(AT.drive, refusal(403));
      await person.press('Enter');
      await person.capture();
    },
  },
  {
    name: 'a copy on this device',
    stored,
    google: { files: [everything] },
    address: link('everything'),
    sites: { [PHOTO]: photo },
    async play(person) {
      await connect(person);
      await menu(person, 'Everything');
      await person.click('button', 'Make a local copy');
      await person.capture();
    },
  },
  {
    name: 'is refreshed',
    stored,
    google,
    address,
    async play(person) {
      await connect(person);
      await menu(person);
      await person.hold(AT.docs);
      await person.click('button', 'Refresh', { in: ['banner'] });
      await person.capture('on its way');
      await person.release(AT.docs);
      await person.capture('there');
    },
  },
  {
    name: 'is closed',
    stored,
    google,
    address,
    async play(person) {
      await connect(person);
      await menu(person);
      await person.click('button', 'Close', { in: ['banner'] });
      await person.capture();
    },
  },
  {
    name: 'another document is opened instead',
    stored,
    google,
    address,
    async play(person) {
      await connect(person);
      await person.click('button', 'Groceries · GT Page document');
      await person.capture();
    },
  },
  {
    name: 'the page is loaded again',
    stored,
    google,
    address,
    async play(person) {
      await connect(person);
      await person.reload();
      await person.capture();
    },
  },
  {
    name: 'signing out closes it',
    stored,
    google,
    address,
    async play(person) {
      await connect(person);
      await person.click('button', 'Google Docs Settings');
      await person.click('button', 'Disconnect Google Docs', {
        in: ['dialog'],
      });
      await person.capture();
    },
  },
];

export const scenes = [...onWebsite, ...byAddress.map(byLink)];

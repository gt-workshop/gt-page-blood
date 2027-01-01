import { few, h, id, library, p, title } from '../documents.mjs';

export const covers = [
  'workspace/DocumentTree.tsx',
  'workspace/DocumentList.tsx',
  'workspace/useDocumentDrag.ts',
  'workspace/listDrag.ts',
  'workspace/FolderDialog.tsx',
  'editor/SidebarHandle.tsx',
  'library/folders.ts',
  'library/order.ts',
];

const named = (title) => ['button', `${title} · GT Page document`];
const more = (title) => ['button', `More actions for “${title}”`];
const folders = {
  'document-folders': [
    { path: 'Letters', files: [id(1)] },
    { path: 'Letters/Old', files: [] },
    { path: 'Travel', files: [] },
  ],
};
/** More folders than fit into a list without a search field. */
const many = {
  'document-folders': [
    ...Array.from({ length: 9 }, (_, i) => ({
      path: `Year ${i + 1}`,
      files: [],
    })),
    { path: 'Letters', files: [id(1)] },
    { path: 'Letters/Old', files: [] },
    { path: 'Letters/Éclair', files: [] },
  ],
};

/** What another tab does when somebody writes into the newest document there. It runs in the page. */
function writeElsewhere(text) {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open('gt.page');
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const change = opening.result.transaction('documents', 'readwrite');
      const documents = change.objectStore('documents');
      documents.getAll().onsuccess = ({ target }) => {
        const [newest] = target.result.sort(
          (a, b) => b.updatedAt - a.updatedAt
        );
        newest.content.content.push({
          type: 'paragraph',
          content: [{ type: 'text', text }],
        });
        documents.put(newest);
      };
      change.oncomplete = () => {
        opening.result.close();
        resolve();
      };
      change.onerror = () => reject(change.error);
    };
  });
}

export const scenes = [
  {
    name: 'another document is opened',
    stored: { documents: few() },
    async play({ click, capture }) {
      await click(...named('Groceries'));
      await capture();
    },
  },
  {
    name: 'the mouse is over a document',
    stored: { documents: few() },
    async play({ hover, capture }) {
      await hover(...named('Groceries'));
      await capture('over its name');
      await hover(...more('Groceries'));
      await capture('over its menu');
      await hover('button', 'New folder');
      await capture('over the new folder');
    },
  },
  {
    name: 'a new document',
    stored: { documents: few() },
    async play({ click, type, capture }) {
      await click('button', 'New document');
      await capture('empty');
      await type('Winter');
      await capture('named after its first words');
    },
  },
  {
    name: 'an empty document is deleted without a question',
    stored: { documents: few() },
    async play({ click, hover, capture }) {
      await click('button', 'New document');
      await hover(...named('Untitled'));
      await capture('has a button for it');
      await click('button', 'Delete empty document');
      await capture('deleted');
    },
  },
  {
    name: 'an empty document with a version asks first',
    stored: {
      documents: library({}, { title: 'Groceries', content: 'Bread.' }),
      versions: library({ title: '', content: 'It had a text.' }),
    },
    async play({ hover, click, capture }) {
      await hover(...named('Untitled'));
      await click('button', 'Delete empty document');
      await capture();
    },
  },
  {
    name: 'an empty document that has a text in another tab stays',
    stored: { documents: few() },
    native: { needs: 'another tab' },
    async play({ page, click, hover, capture }) {
      await click('button', 'New document');
      await page.evaluate(writeElsewhere, 'Bread and milk.');
      await hover(...named('Untitled'));
      await click('button', 'Delete empty document');
      await capture();
    },
  },
  {
    name: 'the menu of a document',
    stored: { documents: few() },
    async play({ hover, click, press, capture }) {
      await hover(...named('Groceries'));
      await click(...more('Groceries'));
      await capture('open');
      await press('ArrowDown');
      await capture('on the second row');
      await press('Escape');
      await capture('closed');
    },
  },
  {
    name: 'the menu of the last document opens upwards',
    size: [1280, 420],
    stored: { documents: few() },
    async play({ hover, click, capture }) {
      await hover(...named('Plans for the garden'));
      await click(...more('Plans for the garden'));
      await capture();
    },
  },
  {
    name: 'a document is renamed from its menu',
    stored: { documents: few() },
    async play({ hover, click, type, press, capture }) {
      await hover(...named('Groceries'));
      await click(...more('Groceries'));
      await click('button', 'Rename');
      await capture('asks for the name');
      await type('Shopping');
      await press('Enter');
      await capture('renamed');
    },
  },
  {
    name: 'a document is deleted from its menu',
    stored: { documents: few() },
    async play({ hover, click, capture }) {
      await hover(...named('Letter to Ada'));
      await click(...more('Letter to Ada'));
      await click('button', 'Delete');
      await capture('asks first');
      await click('button', 'Delete', { in: ['alertdialog'] });
      await capture('the next one is open');
    },
  },
  {
    name: 'a document is moved with the keyboard',
    stored: { documents: few() },
    async play({ find, press, capture }) {
      await find(...named('Letter to Ada')).focus();
      await press('Alt+ArrowDown');
      await capture('one down');
      await press('Alt+ArrowDown');
      await press('Alt+ArrowDown');
      await capture('at the end it stays');
      await press('Alt+ArrowUp');
      await capture('one up');
    },
  },
  {
    name: 'the order cannot be saved',
    stored: { documents: few(), full: true },
    async play({ find, press, capture }) {
      await find(...named('Letter to Ada')).focus();
      await press('Alt+ArrowDown');
      await capture();
    },
  },
  {
    name: 'folders close and open',
    stored: { documents: few(), settings: folders },
    async play({ click, capture }) {
      await capture('open');
      await click('button', 'Letters');
      await capture('one is closed');
      await click('button', 'Documents');
      await capture('all are closed');
    },
  },
  {
    name: 'a closed folder opens for its document',
    stored: {
      documents: few(),
      settings: { ...folders, active: id(2) },
    },
    async play({ click, hover, capture }) {
      await click('button', 'Letters');
      await hover(...named('Groceries'));
      await click(...more('Groceries'));
      await click('button', 'Move');
      await click('radio', 'Letters');
      await click('button', 'Move', { in: ['dialog'] });
      await capture('open again');
    },
  },
  {
    name: 'the list begins anew when the library opens again',
    stored: { documents: few(), settings: folders },
    async play({ find, press, click, capture }) {
      await find(...named('Groceries')).focus();
      await press('Alt+ArrowDown');
      await click('button', 'Letters');
      await capture('moved and closed');
      await click('button', 'Toggle library');
      await click('button', 'Toggle library');
      await capture('as at the start');
    },
  },
  {
    name: 'an open menu goes with the library',
    stored: { documents: few() },
    async play({ hover, click, resize, capture }) {
      await hover(...named('Groceries'));
      await click(...more('Groceries'));
      await resize(900, 800);
      await capture('a narrow window');
      await click('button', 'Toggle library');
      await capture('closed when the library is back');
    },
  },
  {
    name: 'a document is dragged between two others',
    stored: { documents: few() },
    async play({ drag, drop, capture }) {
      await drag(named('Letter to Ada'), named('Groceries'), { drop: false });
      await capture('on the way');
      await drop();
      await capture('dropped');
    },
  },
  {
    name: 'a drag is given up with Escape',
    stored: { documents: few() },
    async play({ drag, press, drop, capture }) {
      await drag(named('Letter to Ada'), named('Plans for the garden'), {
        drop: false,
      });
      await press('Escape');
      await capture('back');
      await drop();
      await capture('and nothing moved');
    },
  },
  {
    name: 'a drag ends outside of the list',
    stored: { documents: few() },
    async play({ drag, drop, capture }) {
      await drag(named('Letter to Ada'), { x: 700, y: 300 }, { drop: false });
      await capture('over the page');
      await drop();
      await capture('nothing moved');
    },
  },
  {
    name: 'a document is dragged into a folder',
    stored: { documents: few(), settings: folders },
    async play({ drag, drop, capture }) {
      await drag(named('Groceries'), ['button', 'Travel'], { drop: false });
      await capture('over the folder');
      await drop();
      await capture('dropped');
    },
  },
  {
    name: 'a document is dragged out of a folder',
    stored: { documents: few(), settings: folders },
    async play({ drag, drop, capture }) {
      await drag(named('Letter to Ada'), named('Plans for the garden'), {
        drop: false,
      });
      await capture('between the others');
      await drop();
      await capture('dropped');
    },
  },
  {
    name: 'a document is dropped into a folder that ends out of sight',
    stored: {
      documents: library(
        ...Array.from({ length: 40 }, (_, i) => ({
          title: `Note ${i + 1}`,
          content: `This is note ${i + 1}.`,
        }))
      ),
      settings: { 'document-folders': [{ path: 'Letters', files: [id(1)] }] },
    },
    async play({ drag, drop, press, capture }) {
      await drag(named('Note 1'), ['button', 'Documents', { nth: 0 }], {
        drop: false,
      });
      await capture('over the folder');
      await drop();
      await capture('the list has followed it');
      await press('ArrowUp');
      await capture('the focus goes on from there');
    },
  },
  {
    name: 'a drag at the edge scrolls a long list',
    size: [1280, 500],
    stored: {
      documents: library(
        ...Array.from({ length: 40 }, (_, i) => ({
          title: `Note ${i + 1}`,
          content: `This is note ${i + 1}.`,
        }))
      ),
    },
    async play({ drag, wait, drop, capture }) {
      await drag(named('Note 2'), { x: 100, y: 452 }, { drop: false });
      await wait(500);
      await capture('scrolled while it waits');
      await drop();
      await capture('dropped');
    },
  },
  {
    name: 'the arrow keys walk through files and folders',
    stored: { documents: few(), settings: folders },
    async play({ find, press, capture }) {
      await find('button', 'Documents').focus();
      await press('ArrowDown', { times: 2 });
      await capture('down twice');
      await press('ArrowLeft');
      await capture('left closes the folder');
      await press('End');
      await capture('the last one');
      await press('Home');
      await press('ArrowRight');
      await capture('right goes to the first inside');
    },
  },
  {
    name: 'a new folder',
    stored: { documents: few() },
    async play({ click, type, press, capture }) {
      await click('button', 'New folder');
      await capture('asks for a name');
      await type('Recipes');
      await press('Enter');
      await capture('made');
    },
  },
  {
    name: 'names that a folder may not have',
    stored: { documents: few(), settings: folders },
    async play({ click, write, paste, press, capture }) {
      await click('button', 'New folder');
      await press('Enter');
      await capture('none');
      await write('textbox', 'Folder name', 'A/B');
      await capture('the message goes away');
      await press('Enter');
      await capture('a slash');
      await write('textbox', 'Folder name', '..');
      await press('Enter');
      await capture('dots');
      await write('textbox', 'Folder name', 'Travel');
      await press('Enter');
      await capture('taken');
      await press('Mod+a');
      await paste('From\tafar');
      await press('Enter');
      await capture('a character that nobody sees');
    },
  },
  {
    name: 'the menu of a folder',
    stored: { documents: few(), settings: folders },
    async play({ hover, click, press, capture }) {
      await hover('button', 'Letters');
      await click(...more('Letters'));
      await capture('of one that is not empty');
      await press('Escape');
      await click(...more('Travel'));
      await capture('of an empty one');
    },
  },
  {
    name: 'a new document in a folder',
    stored: { documents: few(), settings: folders },
    async play({ click, capture }) {
      await click(...more('Travel'));
      await click('button', 'New document', {
        in: ['navigation', 'Documents'],
      });
      await capture();
    },
  },
  {
    name: 'a folder in a folder',
    stored: { documents: few(), settings: folders },
    async play({ click, type, press, capture }) {
      await click(...more('Travel'));
      await click('button', 'New folder', {
        in: ['group', 'Documents'],
      });
      await capture('asks for a name');
      await type('Norway');
      await press('Enter');
      await capture('made');
    },
  },
  {
    name: 'a folder is renamed with what is in it',
    stored: { documents: few(), settings: folders },
    async play({ click, type, press, capture }) {
      await click(...more('Letters'));
      await click('button', 'Rename');
      await capture('asks for a name');
      await type('Post');
      await press('Enter');
      await capture('renamed');
    },
  },
  {
    name: 'a folder is moved into another one',
    stored: { documents: few(), settings: folders },
    async play({ click, capture }) {
      await click(...more('Letters'));
      await click('button', 'Move');
      await capture('asks where to');
      await click('radio', 'Travel');
      await capture('chosen');
      await click('button', 'Move', { in: ['dialog'] });
      await capture('moved');
    },
  },
  {
    name: 'a folder is moved to where its name is taken',
    stored: {
      documents: few(),
      settings: {
        'document-folders': [
          { path: 'Travel', files: [] },
          { path: 'Travel/Letters', files: [] },
          { path: 'Letters', files: [id(1)] },
        ],
      },
    },
    async play({ click, capture }) {
      await click(...more('Letters'), { nth: 0 });
      await click('button', 'Move');
      await click('radio', 'Travel');
      await click('button', 'Move', { in: ['dialog'] });
      await capture('says so');
      await click('radio', 'Letters');
      await capture('another choice');
    },
  },
  {
    name: 'an empty folder is deleted',
    stored: { documents: few(), settings: folders },
    async play({ click, capture }) {
      await click(...more('Travel'));
      await click('button', 'Delete');
      await capture();
    },
  },
  {
    name: 'the folder to move to is searched in a long list',
    stored: { documents: few(), settings: many },
    async play({ hover, click, type, press, capture }) {
      await hover(...named('Groceries'));
      await click(...more('Groceries'));
      await click('button', 'Move');
      await capture('all folders');
      await type('ecl');
      await capture('finds it without the accent');
      await type('xyz');
      await capture('finds nothing');
      await press('Backspace', { times: 3 });
      await press('Enter');
      await capture('moved');
    },
  },
  {
    name: 'the outline goes to a heading',
    size: [1280, 500],
    stored: {
      documents: library({
        content: [
          title('A long way'),
          ...Array.from({ length: 6 }, (_, i) => [
            h((i % 3) + 1, `Part ${i + 1}`),
            p('Some words about the way, and some more about the weather.'),
            p('And then a rest.'),
          ]).flat(),
        ],
      }),
    },
    async play({ click, capture }) {
      await capture('at the top');
      await click('button', 'Part 5');
      await capture('at the fifth part');
    },
  },
  {
    name: 'the outline follows what is written',
    stored: { documents: few() },
    async play({ clickText, press, type, capture }) {
      await clickText('stayed in.', { side: 'end' });
      await press('Enter');
      await press('Mod+Alt+1');
      await type('The harbor');
      await capture('a new heading');
      await press('Backspace', { times: 10 });
      await capture('without a text');
    },
  },
  {
    name: 'the width changes',
    stored: { documents: few() },
    async play({ find, drag, press, capture }) {
      const handle = ['separator', 'Resize Library'];
      await drag(handle, { x: 320, y: 400 });
      await capture('dragged wider');
      await find(...handle).focus();
      await press('ArrowLeft', { times: 3 });
      await capture('three keys smaller');
      await press('Shift+ArrowRight');
      await capture('a large step');
      await press('End');
      await capture('as wide as it can be');
      await press('Home');
      await capture('as narrow as it can be');
      await press('Enter');
      await capture('back to its own width');
    },
  },
  {
    name: 'the width goes back with a double click',
    stored: { documents: few(), settings: { 'library-width': 330 } },
    async play({ hover, click, capture }) {
      const handle = ['separator', 'Resize Library'];
      await hover(...handle);
      await capture('over the handle');
      await click(...handle, { times: 2 });
      await capture('back');
    },
  },
  {
    name: 'many documents scroll',
    stored: {
      documents: library(
        ...Array.from({ length: 60 }, (_, i) => ({
          title: `Note ${i + 1}`,
          content: `This is note ${i + 1}.`,
        }))
      ),
    },
    async play({ scroll, capture }) {
      await capture('at the top');
      await scroll(named('Note 5'), 700);
      await capture('further down');
    },
  },
  {
    name: 'files show what they are',
    stored: {
      documents: library(
        { title: 'readme', content: 'From Markdown.', importFormat: 'md' },
        { title: 'page', content: 'From MDX.', importFormat: 'mdx' },
        { title: 'plain', content: 'From a text.', importFormat: 'txt' },
        {
          title: 'guide',
          content: 'From GitHub.',
          githubUrl: 'https://github.com/river/docs/blob/main/guide.md',
        }
      ),
    },
    async play({ click, capture }) {
      await capture('Markdown');
      await click('button', 'guide · GitHub · MD');
      await capture('GitHub');
    },
  },
  {
    name: 'the links at the bottom open in a window of their own',
    stored: { documents: few() },
    async play({ click, capture }) {
      await click('link', 'Terms of Service');
      await click('link', 'Privacy Policy');
      await capture();
    },
  },
];

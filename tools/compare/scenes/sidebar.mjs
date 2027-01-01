import { few, id, library } from '../documents.mjs';

export const covers = [
  'src/workspace/DocumentTree.tsx',
  'src/workspace/DocumentList.tsx',
  'src/workspace/useDocumentDrag.ts',
  'src/workspace/listDrag.ts',
  'src/workspace/FolderDialog.tsx',
  'src/editor/SidebarHandle.tsx',
  'src/library/folders.ts',
  'src/library/order.ts',
];

const named = (title) => ['button', `${title} · GT Page document`];
const folders = {
  'document-folders': [
    { path: 'Letters', files: [id(1)] },
    { path: 'Letters/Old', files: [] },
    { path: 'Travel', files: [] },
  ],
};

export const scenes = [
  {
    name: 'opens for the first time',
  },
  {
    name: 'with saved documents',
    stored: { documents: few() },
  },
  {
    name: 'another document is opened',
    stored: { documents: few() },
    async play({ click, capture }) {
      await click(...named('Groceries'));
      await capture();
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
    name: 'the width changes',
    stored: { documents: few() },
    async play({ find, drag, press, capture }) {
      const handle = ['separator', 'Resize Library'];
      await drag(handle, { x: 320, y: 400 });
      await capture('dragged wider');
      await find(...handle).focus();
      await press('ArrowLeft', { times: 3 });
      await capture('three keys smaller');
      await press('Enter');
      await capture('back to its own width');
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
];

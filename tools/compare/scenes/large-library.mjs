// So many documents that the new version divides them into groups, which a browser leaves out while they are out of sight.
// Nobody may notice: see packages/page/files/list.blood. Groups begin with the notes 5 and 65 in the first folder, and
// with the notes 118, 125, 151, 178, 211 and 238 outside of folders.
import { id, library } from '../documents.mjs';

export const covers = [
  'workspace/DocumentTree.tsx',
  'workspace/DocumentList.tsx',
  'workspace/useDocumentDrag.ts',
];

const ids = (from, to) =>
  Array.from({ length: to - from + 1 }, (_, i) => id(from + i));
const stored = {
  documents: library(
    ...Array.from({ length: 240 }, (_, i) => ({
      title: `Note ${i + 1}`,
      content: `This is note ${i + 1}.`,
    }))
  ),
  settings: {
    'document-folders': [
      { path: 'Letters', files: ids(1, 75) },
      { path: 'Letters/Old', files: ids(76, 90) },
      { path: 'Travel', files: ids(91, 100) },
    ],
  },
};
const note = (number) => ['button', `Note ${number} · GT Page document`];
const more = (number) => ['button', `More actions for “Note ${number}”`];
/** A point in the list that is never right between two rows. On a phone, the library has to be open for it. */
const LIST = { x: 150, y: 396, in: ['navigation', 'Documents'] };
/** Brings a note outside of folders into the middle of the list. Each row is 32 pixels high. */
const show = (scroll, number) => scroll(LIST, 32 * (number - 6));

export const scenes = [
  {
    name: 'scrolling from the top to the end',
    stored,
    async play({ scroll, capture }) {
      await capture('at the top');
      for (const by of [500, 1500, 1700]) {
        await scroll(LIST, by);
        await capture(`${by} further`);
      }
      await scroll(LIST, 9000);
      await capture('at the end');
      await scroll(LIST, -1000);
      await capture('a little back');
    },
  },
  {
    name: 'on a phone',
    phone: true,
    stored,
    async play({ click, scroll, capture }) {
      await click('button', 'Toggle library');
      await capture('the library');
      await scroll(LIST, 3900);
      await capture('further down');
    },
  },
  {
    name: 'a menu that reaches into the next group',
    stored,
    async play({ scroll, click, press, wait, capture }) {
      await show(scroll, 124);
      await click(...more(124));
      await capture('open');
      await press('Escape', { time: 40 });
      await capture('on its way out');
      await wait(1000);
      await capture('closed');
      await click(...more(119));
      await click(...more(117), { time: 40 });
      await capture('another one opens while it closes');
    },
  },
  {
    name: 'the focus walks from group to group',
    stored,
    async play({ scroll, find, press, capture }) {
      await show(scroll, 124);
      await find(...note(123)).focus();
      for (const number of [124, 125]) {
        await press('ArrowDown');
        await capture(`on note ${number}`);
      }
      await press('ArrowUp', { times: 8 });
      await capture('on note 117');
      await press('End');
      await capture('on the last one');
      await press('ArrowUp', { times: 2 });
      await capture('on the first one of its group');
      await press('Home');
      await press('ArrowDown', { times: 2 });
      await capture('on a folder');
    },
  },
  {
    name: 'the keys go on from a document that somebody clicks',
    stored,
    async play({ scroll, click, press, capture }) {
      await scroll(LIST, 32 * 88);
      await click(...note(93));
      await capture('in a folder');
      await press('ArrowDown');
      await capture('the next one in the folder');
      await scroll(LIST, 32 * 30);
      await click(...note(125));
      await capture('where a group begins');
      await press('ArrowUp');
      await capture('the last one of the group before');
    },
  },
  {
    name: 'a document moves from group to group with the keyboard',
    stored,
    async play({ scroll, find, press, capture }) {
      await show(scroll, 124);
      await find(...note(123)).focus();
      for (const times of [1, 1, 3]) {
        await press('Alt+ArrowDown', { times });
        await capture(`down ${times}`);
      }
      await press('Alt+ArrowUp', { times: 9 });
      await capture('up 9');
      await press('ArrowDown');
      await capture('the focus goes on from there');
    },
  },
  {
    name: 'the document at which a group begins moves',
    stored,
    async play({ scroll, find, press, capture }) {
      await show(scroll, 124);
      await find(...note(125)).focus();
      await press('Alt+ArrowDown', { times: 2 });
      await capture('down');
      await press('Alt+ArrowUp', { times: 9 });
      await capture('up');
    },
  },
  {
    name: 'a document is dragged from group to group',
    stored,
    async play({ scroll, drag, drop, wait, capture }) {
      await show(scroll, 124);
      await drag(note(121), note(128), { drop: false, time: 40 });
      await capture('the others make room');
      await wait(1000);
      await capture('they have made room');
      await drop();
      await capture('dropped');
      await drag(note(126), note(116), {
        over: [note(130), note(116), note(130)],
        drop: false,
        time: 40,
      });
      await capture('back and on');
      await drop();
      await capture('dropped again');
    },
  },
  {
    name: 'a drag comes back and is given up at once',
    stored,
    async play({ scroll, drag, press, wait, capture }) {
      await show(scroll, 124);
      await drag(note(121), note(124), {
        over: [note(128)],
        drop: false,
        time: 0,
      });
      await press('Escape', { time: 0 });
      await capture('some rows are still on their way');
      await wait(40);
      await capture('after 40 ms');
      await wait(160);
      await capture('at the end');
    },
  },
  {
    name: 'a document is dragged while the writing analysis is open',
    stored,
    async play({ scroll, click, drag, capture }) {
      await show(scroll, 124);
      await click('button', /^Readability/);
      await drag(note(121), note(127));
      await capture('down, and it stays');
      await drag(note(129), note(119));
      await capture('up, and it closes');
    },
  },
  {
    name: 'a document is dragged between folders',
    stored,
    async play({ scroll, drag, drop, capture }) {
      await scroll(LIST, 32 * 88);
      await drag(note(93), note(74), { drop: false });
      await capture('into a long list');
      await drop();
      await capture('dropped');
      await drag(note(103), ['button', 'Travel'], { drop: false });
      await capture('over a folder');
      await drop();
      await capture('dropped there');
      await drag(note(95), note(102), { drop: false });
      await capture('to the top');
    },
  },
  {
    name: 'a document is dropped into a folder that ends far below',
    stored,
    async play({ scroll, drag, drop, press, capture }) {
      await scroll(LIST, 32 * 88);
      // Left of the documents in a folder is the folder around it.
      await drag(note(95), { x: 15, y: 532 }, { drop: false });
      await capture('beside the list');
      await drop();
      await capture('the list has followed it');
      await press('ArrowUp');
      await capture('the focus goes on from there');
    },
  },
  {
    name: 'folders close and open',
    stored,
    async play({ click, scroll, capture }) {
      await click('button', 'Old', { in: ['group', 'Letters'] });
      await capture('one inside');
      await click('button', 'Letters', { in: ['group', 'Documents'] });
      await capture('the one around it');
      await scroll(LIST, 1200);
      await capture('further down');
      await scroll(LIST, -1200);
      await click('button', 'Letters', { in: ['group', 'Documents'] });
      await capture('open again');
    },
  },
  {
    name: 'a document is added, renamed and deleted',
    stored,
    async play({ scroll, click, type, press, capture }) {
      await click('button', 'New document');
      await capture('a new one');
      await show(scroll, 124);
      await click(...more(125));
      await click('button', 'Rename');
      await type('Another name');
      await press('Enter');
      await capture('renamed');
      await click(...more(124));
      await click('button', 'Delete');
      await press('Enter');
      await capture('deleted');
    },
  },
];

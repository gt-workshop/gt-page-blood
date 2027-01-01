// Somebody goes to another program and comes back. The window stays where it is, but it has no cursor and no rings meanwhile,
// what is selected turns grey, and whatever closes when the focus goes is closed.
import {
  component,
  few,
  image,
  library,
  link,
  mdx,
  mixed,
  p,
  picture,
} from '../documents.mjs';
import { savedEditor } from '../editor.mjs';

export const covers = [
  'editor/Surfaces.tsx',
  'editor/EditorMenu.tsx',
  'editor/LinkPopover.tsx',
  'editor/MdxControls.tsx',
  'editor/MdxDocControls.tsx',
  'editor/drag.ts',
  'editor/imageDrag.ts',
  'editor/textStyle.ts',
  'editor/page.css',
  'editor/surfaces.css',
  'workspace/DocumentList.tsx',
  'workspace/useDocumentDrag.ts',
  'workspace/host.css',
];

const river = () =>
  library({
    title: 'Rivers',
    content: [
      p('See the ', link('field notes', 'https://example.com/notes'), '.'),
      image(picture(360, 120), 'Mountains'),
      p('It was a cold winter.'),
    ],
  });
const guide = (...blocks) =>
  library({ title: 'guide.mdx', importFormat: 'mdx', content: mdx(...blocks) });
const groceries = ['button', 'Groceries · GT Page document'];
const itsMenu = ['button', 'More actions for “Groceries”'];

export const scenes = [
  {
    name: 'the cursor goes, and comes back',
    stored: { documents: few() },
    async play({ clickText, goAway, comeBack, type, capture }) {
      await clickText('Dear Ada,', { side: 'end' });
      await capture('in the text');
      await goAway();
      await capture('without one');
      await comeBack();
      await capture('where it was');
      await type(' hello');
      await capture('writing goes on');
    },
  },
  {
    name: 'selected text turns grey',
    stored: { documents: few() },
    async play({ select, goAway, comeBack, press, capture }) {
      await select('river', 'morning');
      await goAway();
      await capture('grey');
      await comeBack();
      await capture('blue again');
      await press('Mod+b');
      await capture('bold');
    },
  },
  {
    name: 'all of a document is selected',
    size: [1280, 1100],
    stored: { documents: mixed() },
    async play({ clickText, press, goAway, comeBack, capture }) {
      await clickText('The boats');
      await press('Mod+a');
      await capture('blue');
      await goAway();
      await capture('grey');
      await comeBack();
      await capture('blue again');
    },
  },
  {
    name: 'all of a document is selected in the dark',
    size: [1280, 1100],
    theme: 'dark',
    stored: { documents: mixed() },
    async play({ clickText, press, goAway, capture }) {
      await clickText('The boats');
      await press('Mod+a');
      await goAway();
      await capture();
    },
  },
  {
    name: 'a selected image',
    stored: { documents: river() },
    async play({ click, goAway, comeBack, press, capture }) {
      await click('img', 'Mountains');
      await goAway();
      await capture('behind');
      await comeBack();
      await press('Backspace');
      await capture('deleted');
    },
  },
  {
    name: 'letters that are not finished yet',
    stored: { documents: few() },
    async play({ clickText, beginToCompose, goAway, comeBack, type, capture }) {
      await clickText('Dear Ada,', { side: 'end' });
      // Without a picture of it: DevTools says nothing about a line below the letters, and then Chrome paints them yellow.
      await beginToCompose('か', 'かわ');
      await goAway();
      await capture('they stay as they are');
      await comeBack();
      await type('x');
      await capture('writing goes on after them');
    },
  },
  {
    name: 'a menu of the top bar closes',
    stored: { documents: few() },
    async play({ click, goAway, comeBack, press, capture }) {
      await click('button', 'Letter to Ada', { in: ['banner'] });
      await capture('open');
      await goAway();
      await capture('closed');
      await comeBack();
      await capture('still closed');
      await press('Enter');
      await capture('a key after it');
    },
  },
  {
    name: 'the menu of a document closes',
    stored: { documents: few() },
    async play({ click, goAway, comeBack, press, capture }) {
      await click(...itsMenu);
      await capture('open');
      await goAway();
      await capture('closed');
      await comeBack();
      await press('ArrowDown');
      await capture('a key after it');
    },
  },
  {
    name: 'the context menu closes',
    stored: { documents: few() },
    async play({ clickText, goAway, comeBack, type, capture }) {
      await clickText('river', { button: 'right' });
      await goAway();
      await capture('closed');
      await comeBack();
      await type('x');
      await capture('replaces the word');
    },
  },
  {
    name: 'the list of font sizes opens again',
    stored: { documents: few() },
    async play({ select, click, goAway, comeBack, press, capture }) {
      await select('river');
      await click('combobox', 'Font size');
      await press('ArrowDown');
      await capture('open');
      await goAway();
      await capture('closed');
      await comeBack();
      await capture('open again');
      await press('Enter');
      await capture('chosen');
    },
  },
  {
    name: 'a font size that is being written is given up',
    stored: { documents: few() },
    async play({ select, click, press, type, goAway, comeBack, capture }) {
      await select('river');
      await click('combobox', 'Font size');
      await press('Mod+a');
      await type('31');
      await goAway();
      await capture('behind');
      await comeBack();
      await capture('back');
    },
  },
  {
    // It is the browser's own list.
    name: 'the list of text styles stays open',
    stored: { documents: few() },
    async play({ select, click, goAway, comeBack, press, capture }) {
      await select('river');
      await click('combobox', 'Text style');
      await goAway();
      await capture('behind');
      await comeBack();
      await press('ArrowDown');
      await capture('a key after it');
      await press('Enter');
      await capture('chosen');
    },
  },
  {
    name: 'the ring of a button',
    stored: { documents: few() },
    async play({ walk, goAway, comeBack, press, capture }) {
      await walk(3);
      await capture('with the keyboard');
      await goAway();
      await capture('no ring');
      await comeBack();
      await capture('there again');
      await press('Tab');
      await capture('the next one');
    },
  },
  {
    // Its buttons are only there for who points at it or has the focus in it.
    name: 'the buttons of a document',
    stored: { documents: few() },
    async play({ find, move, goAway, comeBack, capture }) {
      await find(...groceries).focus();
      await move(700, 600);
      await capture('there');
      await goAway();
      await capture('gone');
      await comeBack();
      await capture('there again');
    },
  },
  {
    name: 'a name in a dialog',
    stored: { documents: few() },
    async play({ click, type, goAway, comeBack, press, capture }) {
      await click(...itsMenu);
      await click('button', 'Rename');
      await capture('asks');
      await goAway();
      await capture('behind');
      await comeBack();
      await type('Food');
      await goAway();
      await comeBack();
      await type('s');
      await press('Enter');
      await capture('renamed');
    },
  },
  {
    name: 'the address of a link',
    stored: { documents: river() },
    async play({ clickText, click, type, goAway, comeBack, press, capture }) {
      await clickText('field notes');
      await goAway();
      await capture('shown behind another window');
      await comeBack();
      await click('button', 'Edit link');
      await press('End');
      await type('/2');
      await goAway();
      await capture('edited behind another window');
      await comeBack();
      await press('Enter');
      await capture('kept');
    },
  },
  {
    name: 'the name of a component is given up',
    stored: {
      documents: guide(
        component('Callout', 'type="tip" title="Mind"', p('The gap.')),
        p('After it.')
      ),
    },
    async play({ click, type, goAway, comeBack, press, capture }) {
      await click('button', 'Component actions');
      await click('button', 'Rename');
      await type('Look');
      await goAway();
      await capture('behind');
      await comeBack();
      await press('Mod+z');
      await capture('a key after it');
    },
  },
  {
    name: 'the title of a tab is given up',
    stored: {
      documents: guide(
        component(
          'Tabs',
          '',
          component('Tab', 'value="One"', p('Row.')),
          component('Tab', 'value="Two"', p('Rest.'))
        ),
        p('After it.')
      ),
    },
    async play({ click, type, goAway, comeBack, capture }) {
      await click('tab', 'One', { times: 2 });
      await capture('edited');
      await type('First');
      await goAway();
      await capture('behind');
      await comeBack();
      await capture('back');
    },
  },
  {
    name: 'a document that is being dragged goes back',
    stored: { documents: few() },
    async play({ drag, goAway, comeBack, move, drop, capture }) {
      await drag(groceries, { x: 120, y: 330 }, { drop: false });
      await capture('on its way');
      await goAway();
      await capture('given up');
      await comeBack();
      await move(120, 240);
      await drop();
      await capture('nothing has moved');
    },
  },
  {
    name: 'an image that is being dragged goes back',
    stored: { documents: river() },
    async play({ drag, goAway, comeBack, drop, capture }) {
      await drag(
        ['img', 'Mountains'],
        { text: 'It was a cold winter.', side: 'end' },
        { drop: false }
      );
      await capture('on its way');
      await goAway();
      await capture('given up');
      await comeBack();
      await drop();
      await capture('nothing has moved');
    },
  },
  {
    // What a note is about stays blue for a while.
    name: 'a passage that was chosen with its note',
    stored: {
      documents: library({
        title: 'Rivers',
        content: 'It was very cold. The letter was written by the keeper.',
      }),
    },
    async play({ click, goAway, comeBack, wait, capture }) {
      await click('button', /^Passive voice “was written”/, { time: 300 });
      await capture('marked');
      await goAway({ time: 300 });
      await capture('behind');
      await wait(3000);
      await comeBack();
      await capture('back after a while');
    },
  },
  {
    name: 'a saved editor of somebody’s own',
    native: { needs: 'a saved editor' },
    stored: async () => ({
      documents: few(),
      raw: { 'gt-page-build': await savedEditor() },
    }),
    async play({ page, wait, goAway, comeBack, type, capture }) {
      await page
        .frameLocator('.custom-frame')
        .getByText('The river was high')
        .first()
        .click();
      await wait(1000);
      await goAway();
      await capture('without a cursor');
      await comeBack();
      await type(' It rained.');
      await capture('writing goes on');
    },
  },
];

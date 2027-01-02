// A document so long that the new version leaves out the blocks and the notes that are far from the window, until they come
// near. Nobody may notice: see packages/doc/web/far and packages/page/web/notes/groups.blood.
import { h, library, p } from '../documents.mjs';
import { story } from '../speed/story.mjs';

export const covers = ['editor/Page.tsx', 'editor/WritingNotes.tsx'];

const LAST = 'The very last part';
const stored = () => {
  const long = story('A long story', 20_000);
  long.content.push(h(2, LAST), p('It is short.'), p('This is the end.'));
  return { documents: library(long) };
};
/** A point in the text. */
const TEXT = { x: 700, y: 500 };
/** So much time goes by until all of the document was looked at. */
const LONG = 4000;
/** In the app the page glides over such a way for a second and a half. Here the original is there at once. */
const WAY = { time: 2000 };

export const scenes = [
  {
    name: 'scrolling from the top to the end',
    stored,
    async play({ scroll, wait, capture }) {
      await capture('at the top');
      await wait(LONG);
      for (const by of [1500, 2500, 30_000]) {
        await scroll(TEXT, by);
        await capture(`${by} further`);
      }
      await scroll(TEXT, 200_000);
      await capture('at the end');
      await scroll(TEXT, -60_000);
      await capture('back to the text');
    },
  },
  {
    name: 'the outline goes to the last part and back',
    stored,
    async play({ click, clickText, type, press, wait, capture }) {
      await wait(LONG);
      await click('button', LAST, WAY);
      await capture('at the last part');
      await clickText('This is the end.', { side: 'end' });
      await type(' Or is it?');
      await capture('written there');
      await click('button', 'A long story', { nth: 1, ...WAY });
      await capture('at the top');
      await press('Mod+z');
      await capture('undone, far below');
    },
  },
  {
    name: 'all of it is marked and copied',
    stored,
    async play({ clickAt, press, wait, capture }) {
      await wait(LONG);
      await clickAt(TEXT.x, TEXT.y);
      await press('Mod+ArrowDown');
      await capture('the cursor at the end');
      await press('Mod+Shift+ArrowUp');
      await capture('marked back to the top');
      await press('Mod+a');
      await press('Mod+c');
      await capture('copied');
      await press('Mod+b');
      await capture('bold');
    },
  },
  {
    name: 'a note is chosen far down',
    stored,
    async play({ scroll, clickText, press, wait, capture }) {
      await wait(LONG);
      await scroll(TEXT, 12_000);
      await clickText('approximately', { nth: 30 });
      await capture('chosen');
      await press('Backspace');
      await wait(LONG);
      await capture('a letter less');
    },
  },
  {
    name: 'in a narrow window, a word with a note opens the list at that note',
    stored,
    size: [600, 800],
    async play({ scroll, clickText, wait, capture }) {
      await wait(LONG);
      await scroll({ x: 300, y: 400 }, 12_000);
      await clickText('approximately', { nth: 30 });
      await capture('chosen');
    },
  },
];

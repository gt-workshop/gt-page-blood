// Drags through the library that chance makes up, looked at after every movement and a moment later. Somebody who is quick
// leaves a list, comes back or lets go while the other rows are still on their way, in more ways than anyone would write
// down. Mistakes there can only be seen for a tenth of a second.
import { id, library } from '../documents.mjs';
import { Dice } from '../random.mjs';

export const covers = ['workspace/useDocumentDrag.ts', 'workspace/listDrag.ts'];

const HOW_MANY = 8;
/** So that whatever takes its time is over. Then it doesn't matter where the original slides by mistake, see motion.mjs. */
const ENOUGH = 200;

const stored = (notes) => ({
  documents: library(
    ...Array.from({ length: notes }, (_, i) => ({
      title: `Note ${i + 1}`,
      content: `This is note ${i + 1}.`,
    }))
  ),
  settings: {
    'document-folders': [
      { path: 'Letters', files: [id(1), id(2), id(3)] },
      { path: 'Letters/Old', files: [id(4)] },
      { path: 'Travel', files: [] },
    ],
  },
});

/** Where the mouse goes next: a little further, to any row, or beside the list. A window only knows 16ths of a pixel. */
function next(dice, y, height) {
  const column = dice.one([45, 60, 100, 180]);
  return dice.weighted([
    [5, () => ({ x: column, y: y - 46 + dice.upTo(91) })],
    [4, () => ({ x: column, y: 235 + dice.upTo(height) })],
    [1, () => ({ x: dice.one([15, 230, 700]), y })],
  ])();
}

export const scenes = Array.from({ length: HOW_MANY }, (_, number) => {
  // A long list scrolls while somebody drags near its edges.
  const isLong = number % 3 === 2;
  return {
    name: `a drag by chance ${number + 1}`,
    stored: stored(isLong ? 40 : 9),
    async play({ find, drag, move, drop, press, wait, capture }) {
      // Here, so that both versions get the same.
      const dice = new Dice(number);
      const note = `Note ${dice.upTo(9)} · GT Page document`;
      const box = await find('button', note).boundingBox();
      let at = { x: box.x + 40, y: Math.round(box.y) + 3 + dice.upTo(25) };
      const start = { x: at.x, y: at.y + dice.one([-6, 6]) };
      await drag(at, start, { drop: false, time: 0 });
      await capture(note);
      for (let i = 3 + dice.upTo(5); i > 0; i--) {
        at = next(dice, at.y, isLong ? 555 : 330);
        await move(at.x, at.y, { time: 0 });
        await capture(`to ${at.x}, ${at.y}`);
        await wait(dice.one([0, 10, 30, 60, 90, 130]));
        await capture('a moment later');
      }
      if (dice.isLucky(0.5)) {
        await press('Escape', { time: 0 });
        await capture('given up');
      }
      await drop({ time: ENOUGH });
      await capture('at the end');
    },
  };
});

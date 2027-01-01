// Tables as Google Docs has them, made at random: cells over several columns and rows, rows that those from above cover, and
// everything that can be in a cell.
import { schema } from 'app/editor/schema.ts';
import {
  Chance,
  randomBlocks,
  randomMarks,
  randomText,
} from '../../../../test/random.mjs';
import { dresses } from './groups.mjs';
import { withPhotos } from './photos.mjs';
import { withPictures } from './pictures.mjs';

const { paragraph, google_table, google_row, google_cell } = schema.nodes;

/** Most cells have a line or some of them, and the others can have anything, also tables. */
function inCell(c) {
  if (c.is(0.12)) return randomBlocks(c);
  const blocks = [];
  do {
    const words = [];
    while (c.is(0.8)) words.push(randomText(c));
    const text = words.join(' ');
    blocks.push(
      paragraph.create(null, text ? schema.text(text, randomMarks(c)) : null)
    );
  } while (c.is(0.3));
  return blocks;
}

/** A table in which every place belongs to one cell, as it is after somebody has merged some. */
function table(c, most) {
  const columns = c.pick([1, 2, 2, 3, 3, 4, 5, 1 + c.below(most)]);
  const count = 1 + c.below(6);
  const merges = c.pick([0, 0.15, 0.5]);
  const taken = Array.from({ length: count }, () => new Set());
  const rows = taken.map((own, row) => {
    const cells = [];
    for (let column = 0; column < columns; column++) {
      if (own.has(column)) continue;
      let [wide, high] = [1, 1];
      while (c.is(merges) && column + wide < columns && !own.has(column + wide))
        wide++;
      while (c.is(merges) && row + high < count) high++;
      for (const below of taken.slice(row, row + high))
        for (let i = 0; i < wide; i++) below.add(column + i);
      cells.push(
        google_cell.create({ colspan: wide, rowspan: high }, inCell(c))
      );
    }
    return cells;
  });
  // Google says that a table can also have rows of different lengths.
  if (c.is(0.15)) rows[c.below(count)].splice(c.below(columns), 1);
  return google_table.create(
    null,
    rows.map((cells) => google_row.create(null, cells))
  );
}

/**
 * A document that consists mostly of tables with at most so many columns, or five. Its pictures have addresses that the
 * original never shows.
 */
export function documentOfTables(c, most = 5) {
  const blocks = [];
  do {
    if (c.is(0.3)) blocks.push(...inCell(c));
    blocks.push(table(c, most));
  } while (c.is(0.3));
  if (c.is(0.5)) blocks.push(...inCell(c));
  return schema.nodes.doc.create({ format: 'page' }, blocks);
}
/** One for a seed, with pictures, and how a window shows it. */
export function tables(seed) {
  const c = new Chance(seed);
  const doc = withPhotos(c, withPictures(c, documentOfTables(c, 30)));
  return {
    doc: doc.toJSON(),
    dresses: dresses(c, doc),
    width: c.pick([1200, 900 + c.below(400), 320 + c.below(700)]),
    height: 800,
    dark: c.is(0.3),
  };
}

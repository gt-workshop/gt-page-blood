/** How numbers vary with the weight. `GDEF` and `HVAR` have a store of that: groups with a row for each number. */

/** One number for a group and a row in it. */
export const variationKey = (group: number, row: number) =>
  group * 0x10000 + row;

/** Clears all rows but these. Their places stay, because other tables name them. */
export function clearRows(store: Buffer, used: Set<number>) {
  for (let group = 0; group < store.readUInt16BE(6); group++) {
    const at = store.readUInt32BE(8 + group * 4);
    const count = store.readUInt16BE(at);
    const words = store.readUInt16BE(at + 2);
    const columns = store.readUInt16BE(at + 4);
    // Some of the numbers in a row are twice as long as the others.
    const size = (columns + (words & 0x7fff)) * (words & 0x8000 ? 2 : 1);
    const first = at + 6 + columns * 2;
    for (let row = 0; row < count; row++)
      if (!used.has(variationKey(group, row)))
        store.fill(0, first + row * size, first + (row + 1) * size);
  }
}

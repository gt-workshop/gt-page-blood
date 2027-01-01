import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { deflateSync, inflateSync } from 'node:zlib';
import { compare } from '../difference.mjs';
import { comparePictures, readWhole } from '../native/pictures.mjs';
import { decode, encode } from '../picture.mjs';
import { Dice } from '../random.mjs';

/** What each filter of a PNG file guesses for a byte, from the one left of it, the one above and the one left of that. */
const GUESSES = [
  () => 0,
  (left) => left,
  (left, up) => up,
  (left, up) => (left + up) >> 1,
  (left, up, corner) =>
    [left, up, corner].toSorted(
      (a, b) =>
        Math.abs(left + up - corner - a) - Math.abs(left + up - corner - b)
    )[0],
];

/** A picture as `encode` writes it, but with another filter in each row. */
function filtered(picture, filters) {
  const file = encode(picture);
  const start = file.indexOf('IDAT') + 4;
  const plain = inflateSync(
    file.subarray(start, start + file.readUInt32BE(start - 8))
  );
  const line = picture.width * 4 + 1;
  const at = (x, y) => (x < 1 || y < 0 ? 0 : plain[y * line + x]);
  const rows = plain.map((byte, i) => {
    const [x, y] = [i % line, Math.floor(i / line)];
    if (!x) return filters[y];
    const guess = GUESSES[filters[y]];
    return byte - guess(at(x - 4, y), at(x, y - 1), at(x - 4, y - 1));
  });
  const body = deflateSync(rows);
  const head = Buffer.from('....IDAT');
  head.writeUInt32BE(body.length, 0);
  // Nobody reads the sum that comes last.
  return Buffer.concat([file.subarray(0, start - 8), head, body, head]);
}

test('a picture is read right, whatever its rows were made smaller with', () => {
  const dice = new Dice(7);
  for (let round = 0; round < 50; round++) {
    const [width, height] = [dice.upTo(9), dice.upTo(7)];
    const pixels = Buffer.from(
      dice.list(width * height * 4, () => dice.upTo(256) - 1)
    );
    const filters = dice.list(height, () => dice.upTo(5) - 1);
    const read = decode(filtered({ width, height, pixels }, filters));
    assert.deepEqual(read, { width, height, pixels }, `filters ${filters}`);
  }
});

test('another shade counts if somebody can see it', () => {
  const draw = (count, shade) => {
    const size = { width: 40, height: 20 };
    const pixels = Buffer.alloc(size.width * size.height * 4, 255);
    for (let i = 0; i < count; i++) pixels.fill(shade, i * 4, i * 4 + 3);
    return encode({ ...size, pixels });
  };
  const differs = (count, shade, wasLarger) => {
    const [one, other] = [draw(0, 255), draw(count, shade)].map((picture) => ({
      picture,
      parts: {},
      wasLarger,
    }));
    return Boolean(compare(one, other));
  };
  assert.ok(!differs(28, 254, false));
  assert.ok(differs(28, 250, false));
  assert.ok(differs(400, 254, false));
  // After a page was larger, shadows aren't as they were.
  assert.ok(!differs(400, 220, true));
  assert.ok(differs(1, 100, true));
});

test('a picture of a window is taken again until nobody can see through it', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'gtp-pictures-'));
  try {
    const path = join(folder, 'a.png');
    const whole = { width: 2, height: 2, pixels: Buffer.alloc(16, 255) };
    const draw = (holes) => {
      const pixels = Buffer.from(whole.pixels);
      pixels.fill(0, 0, holes * 4);
      writeFileSync(path, encode({ ...whole, pixels }));
    };
    let holes = 3;
    draw(holes);
    const { file, ...picture } = await readWhole(path, () => draw(--holes));
    assert.equal(holes, 0);
    assert.deepEqual(picture, whole);
    assert.deepEqual(comparePictures(file, picture, {}).areas, []);
    // If it never gets better, it counts as it is.
    let tries = 0;
    draw(1);
    await readWhole(path, () => tries++);
    assert.equal(tries, 5);
  } finally {
    rmSync(folder, { recursive: true });
  }
});

// Makes the files of pictures that move, because browsers don't write any.
import { crc32 } from 'node:zlib';
import { encode } from './picture.mjs';

/** A whole number in so many bytes, the smallest first. */
const little = (n, size) =>
  Buffer.from(Array.from({ length: size }, (_, i) => (n >>> (8 * i)) & 255));
const big = (n, size) => little(n, size).reverse();
const text = (words) => Buffer.from(words, 'latin1');

/** A part of a PNG. */
export function pngPart(name, body) {
  const all = Buffer.concat([text(name), body]);
  return Buffer.concat([big(body.length, 4), all, big(crc32(all), 4)]);
}
/** A part of a WebP, which ends at an even place. */
const webpPart = (name, ...bodies) => {
  const body = Buffer.concat(bodies);
  const end = Buffer.alloc(body.length % 2);
  return Buffer.concat([text(name), little(body.length, 4), body, end]);
};
/** The parts of a PNG or of a WebP, each with its name. */
function parts(file, isPng) {
  const out = [];
  for (let at = isPng ? 8 : 12; at < file.length; ) {
    const size = isPng ? file.readUInt32BE(at) : file.readUInt32LE(at + 4);
    const name = file.toString('latin1', at + (isPng ? 4 : 0)).slice(0, 4);
    out.push([name, file.subarray(at + 8, at + 8 + size)]);
    at += 8 + size + (isPng ? 4 : size % 2);
  }
  return out;
}

/** What becomes of a frame when its time is over. Only GIFs and PNGs can bring back what was there. */
const AFTER = ['stays', 'leaves a hole', 'brings back'];

/**
 * A PNG that is played so many times, and 0 is for ever. Each of its frames is the file of a PNG that stands still, with
 * the same kind of colors: { file, at: [x, y, width, height], stays, after, isOver }. It stays for so many milliseconds, and
 * what was there shines through it if it `isOver` that. Other programs show `hidden`, or else the first frame, which has to
 * be as large as the whole picture then.
 */
export function movingPng(width, height, frames, { plays = 0, hidden } = {}) {
  const first = parts(frames[0].file, true);
  const [[, head]] = first;
  const pixels = (file) => {
    const all = parts(file, true).filter(([name]) => name === 'IDAT');
    return Buffer.concat(all.map(([, body]) => body));
  };
  const size = [big(width, 4), big(height, 4), head.subarray(8)];
  const count = [big(frames.length, 4), big(plays, 4)];
  const out = [
    frames[0].file.subarray(0, 8),
    pngPart('IHDR', Buffer.concat(size)),
    pngPart('acTL', Buffer.concat(count)),
    ...first
      .filter(([name]) => name === 'PLTE' || name === 'tRNS')
      .map(([name, body]) => pngPart(name, body)),
  ];
  if (hidden) out.push(pngPart('IDAT', pixels(hidden)));
  let number = 0;
  for (const { file, at, stays = 30, after = 'stays', isOver } of frames) {
    const [x, y, wide, high] = at;
    const place = [number++, wide, high, x, y].map((n) => big(n, 4));
    const time = [big(stays, 2), big(1000, 2)];
    const how = Buffer.from([AFTER.indexOf(after), isOver ? 1 : 0]);
    out.push(pngPart('fcTL', Buffer.concat([...place, ...time, how])));
    const own = pixels(file);
    if (number === 1 && !hidden) out.push(pngPart('IDAT', own));
    else out.push(pngPart('fdAT', Buffer.concat([big(number++, 4), own])));
  }
  return Buffer.concat([...out, pngPart('IEND', Buffer.alloc(0))]);
}

/** The same as a WebP, whose frames are WebPs that stand still. They can only go to even places. */
export function movingWebp(width, height, frames, { plays = 0 } = {}) {
  const size = (w, h) => Buffer.concat([little(w - 1, 3), little(h - 1, 3)]);
  const all = frames.map(
    ({ file, at, stays = 30, after = 'stays', isOver }) => {
      const [x, y, wide, high] = at;
      const place = [little(x / 2, 3), little(y / 2, 3), size(wide, high)];
      const how = Buffer.from([(isOver ? 0 : 2) | AFTER.indexOf(after)]);
      const pixels = parts(file, false)
        .filter(([name]) => ['ALPH', 'VP8 ', 'VP8L'].includes(name))
        .map(([name, body]) => webpPart(name, body));
      return webpPart('ANMF', ...place, little(stays, 3), how, ...pixels);
    }
  );
  // It moves, and something can shine through.
  const flags = little(0x12, 4);
  const body = [
    webpPart('VP8X', flags, size(width, height)),
    webpPart('ANIM', Buffer.alloc(4), little(plays, 2)),
    ...all,
  ];
  return webpPart('RIFF', text('WEBP'), ...body);
}

/**
 * The file of a WebP, a PNG or a GIF that is played once. Each of its frames is a box with a frame in one color, and what was
 * there shines through its middle: { at, color, line, after }.
 */
export function film(format, width, height, boxes) {
  const frames = boxes.map(({ color, line = Infinity, ...box }) => {
    const [, , wide, high] = box.at;
    const isColored = Array.from({ length: wide * high }, (_, i) => {
      const [x, y] = [i % wide, Math.floor(i / wide)];
      return Math.min(x, y, wide - 1 - x, high - 1 - y) < line;
    });
    return { ...box, color, isColored, isOver: true };
  });
  if (format === 'gif') return movingGif(width, height, frames);
  const [move, still] =
    format === 'png' ? [movingPng, stillPng] : [movingWebp, stillWebp];
  const all = frames.map((frame) => ({ ...frame, file: still(frame) }));
  return move(width, height, all, { plays: 1 });
}

function stillPng({ at: [, , width, height], color, isColored }) {
  const pixels = Buffer.from(
    isColored.flatMap((is) => (is ? [...color, 255] : [0, 0, 0, 0]))
  );
  return encode({ width, height, pixels });
}

/** Writes numbers one after the other, each with so many bits, the lowest of them first. */
function bits(numbers) {
  const out = [];
  let count = 0;
  for (const [n, size] of numbers)
    for (let i = 0; i < size; i++, count++)
      out[count >> 3] |= ((n >> i) & 1) << (count & 7);
  return Buffer.from(out);
}

/** A WebP without loss, in which each part of a color is its own or 0. */
function stillWebp({ at: [, , width, height], color, isColored }) {
  const [red, green, blue] = color;
  const codes = [green, red, blue, 255].flatMap((n) => [
    // Two values, which are 0 and this one.
    ...[
      [3, 2],
      [1, 1],
      [0, 8],
      [n, 8],
    ],
  ]);
  const body = bits([
    ...[
      [0x2f, 8],
      [width - 1, 14],
      [height - 1, 14],
      [1, 1],
      [0, 3],
    ],
    // Nothing is changed or remembered, and one set of codes is for all.
    [0, 3],
    ...codes,
    // No pixel is a copy of others.
    [1, 4],
    ...isColored.map((is) => [is ? 15 : 0, 4]),
  ]);
  return webpPart('RIFF', text('WEBP'), webpPart('VP8L', body));
}

function movingGif(width, height, frames) {
  const word = (n) => little(n, 2);
  const out = [text('GIF89a'), word(width), word(height), Buffer.alloc(3)];
  for (const { at, color, after = 'stays', isColored } of frames) {
    // It stays for three hundredths of a second, and its first color isn't seen.
    const how = [((AFTER.indexOf(after) + 1) << 2) | 1, 3, 0, 0, 0];
    out.push(Buffer.from([0x21, 0xf9, 4, ...how, 0x2c]), ...at.map(word));
    out.push(Buffer.from([0x80, 0, 0, 0, ...color, 2]));
    // A code has three bits as long as every third one says that all begins again.
    const codes = isColored.flatMap((is, i) => [
      ...(i % 2 === 0 ? [[4, 3]] : []),
      [is ? 1 : 0, 3],
    ]);
    const pixels = bits([...codes, [5, 3]]);
    for (let i = 0; i < pixels.length; i += 255) {
      const part = pixels.subarray(i, i + 255);
      out.push(Buffer.from([part.length]), part);
    }
    out.push(Buffer.alloc(1));
  }
  return Buffer.concat([...out, Buffer.from([0x3b])]);
}

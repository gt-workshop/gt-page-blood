// Reads, compares and writes pictures. PNG is simple enough to do without a library.
import { crc32, deflateSync, inflateSync } from 'node:zlib';

const SIGNATURE = Buffer.from('89504e470d0a1a0a', 'hex');

/** The pixels of a PNG file, four bytes each. */
export function decode(file) {
  const parts = [];
  let width, height, channels;
  for (let at = 8; at < file.length; ) {
    const size = file.readUInt32BE(at);
    const type = file.toString('latin1', at + 4, at + 8);
    const body = file.subarray(at + 8, at + 8 + size);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      channels = { 2: 3, 6: 4 }[body[9]];
      if (body[8] !== 8 || !channels || body[12])
        throw new Error('This kind of PNG is not supported');
    } else if (type === 'IDAT') parts.push(body);
    at += size + 12;
  }
  const raw = inflateSync(Buffer.concat(parts));
  const stride = width * channels;
  const pixels = Buffer.alloc(width * height * 4, 255);
  let previous = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const start = y * (stride + 1);
    const filter = raw[start];
    const row = raw.subarray(start + 1, start + 1 + stride);
    for (let i = 0; i < stride; i++) {
      const left = i < channels ? 0 : row[i - channels];
      const up = previous[i];
      const corner = i < channels ? 0 : previous[i - channels];
      if (filter === 1) row[i] += left;
      else if (filter === 2) row[i] += up;
      else if (filter === 3) row[i] += (left + up) >> 1;
      else if (filter === 4) {
        const guess = left + up - corner;
        const a = Math.abs(guess - left);
        const b = Math.abs(guess - up);
        const c = Math.abs(guess - corner);
        row[i] += a <= b && a <= c ? left : b <= c ? up : corner;
      }
    }
    for (let x = 0; x < width; x++)
      row.copy(pixels, (y * width + x) * 4, x * channels, (x + 1) * channels);
    previous = row;
  }
  return { width, height, pixels };
}

/** Up to this much of 255, nobody sees that a color is another one. */
export const FAINT = 3;

/** A PNG file with these pixels, four bytes each. */
export function encode({ width, height, pixels }) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++)
    pixels.copy(
      raw,
      y * (width * 4 + 1) + 1,
      y * width * 4,
      (y + 1) * width * 4
    );
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 6, 0, 0, 0], 8);
  const part = (type, body) => {
    const named = Buffer.concat([Buffer.from(type, 'latin1'), body]);
    const out = Buffer.alloc(body.length + 12);
    out.writeUInt32BE(body.length, 0);
    named.copy(out, 4);
    out.writeUInt32BE(crc32(named), body.length + 8);
    return out;
  };
  return Buffer.concat([
    SIGNATURE,
    part('IHDR', head),
    part('IDAT', deflateSync(raw, { level: 3 })),
    part('IEND', Buffer.alloc(0)),
  ]);
}

/** A part of a PNG file, as a PNG: where it begins and how large it is, in pixels. */
export const crop = (file, rect) => cut(decode(file), rect);

/** The same for a picture whose pixels are known. */
export function cut(all, { x, y, width, height }) {
  const [left, top] = [Math.max(0, x), Math.max(0, y)];
  const wide = Math.min(all.width, x + width) - left;
  const high = Math.min(all.height, y + height) - top;
  const pixels = Buffer.alloc(wide * high * 4);
  for (let row = 0; row < high; row++) {
    const from = ((top + row) * all.width + left) * 4;
    all.pixels.copy(pixels, row * wide * 4, from, from + wide * 4);
  }
  return encode({ width: wide, height: high, pixels });
}

/**
 * Where two pictures differ: how many pixels, how many of those so much that a person could see it, within which box
 * and by how much at most. `shown` is the new one, pale, with every other pixel in red. No difference is too small,
 * since one browser draws both.
 */
export function differ(one, two) {
  if (one.equals(two)) return undefined;
  const a = decode(one);
  const b = decode(two);
  const width = Math.max(a.width, b.width);
  const height = Math.max(a.height, b.height);
  const pixels = Buffer.alloc(width * height * 4, 255);
  let count = 0;
  let clear = 0;
  let most = 0;
  const box = { left: width, top: height, right: 0, bottom: 0 };
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4;
      const inA = x < a.width && y < a.height;
      const inB = x < b.width && y < b.height;
      const i = (y * a.width + x) * 4;
      const j = (y * b.width + x) * 4;
      let by = 255;
      if (inA && inB) {
        by = 0;
        for (let c = 0; c < 4; c++)
          by = Math.max(by, Math.abs(a.pixels[i + c] - b.pixels[j + c]));
      }
      if (by) {
        count++;
        if (by > FAINT) clear++;
        most = Math.max(most, by);
        box.left = Math.min(box.left, x);
        box.top = Math.min(box.top, y);
        box.right = Math.max(box.right, x + 1);
        box.bottom = Math.max(box.bottom, y + 1);
        pixels.set([230, 0, 40], at);
      } else
        for (let c = 0; c < 3; c++)
          pixels[at + c] = 255 - ((255 - b.pixels[j + c]) >> 2);
    }
  if (!count) return undefined;
  return {
    count,
    clear,
    most,
    box,
    sizes: a.width === b.width && a.height === b.height ? undefined : [a, b],
    shown: encode({ width, height, pixels }),
  };
}

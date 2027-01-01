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
  for (let y = 0; y < height; y++) {
    const from = y * (stride + 1) + 1;
    unfilter(raw, from, stride, channels);
    let at = y * width * 4;
    if (channels === 4) raw.copy(pixels, at, from, from + stride);
    else
      for (let i = from; i < from + stride; i += 3, at += 4) {
        pixels[at] = raw[i];
        pixels[at + 1] = raw[i + 1];
        pixels[at + 2] = raw[i + 2];
      }
  }
  return { width, height, pixels };
}

/**
 * Gives the row that starts at `from` its real bytes. In the file, each is only what has to be added to a guess from the
 * bytes before it and above it. The byte in front of a row says which guess. A picture has millions of them, so this is
 * written to be fast.
 */
function unfilter(raw, from, stride, channels) {
  const [filter, end, line] = [raw[from - 1], from + stride, stride + 1];
  const isFirst = from === 1;
  if (filter === 1 || (filter === 4 && isFirst))
    for (let i = from + channels; i < end; i++) raw[i] += raw[i - channels];
  else if (filter === 2 && !isFirst)
    for (let i = from; i < end; i++) raw[i] += raw[i - line];
  else if (filter === 3)
    for (let i = from; i < end; i++) {
      const left = i < from + channels ? 0 : raw[i - channels];
      raw[i] += (left + (isFirst ? 0 : raw[i - line])) >> 1;
    }
  else if (filter === 4) {
    for (let i = from; i < from + channels; i++) raw[i] += raw[i - line];
    for (let i = from + channels; i < end; i++) {
      const left = raw[i - channels];
      const up = raw[i - line];
      const corner = raw[i - line - channels];
      const a = Math.abs(up - corner);
      const b = Math.abs(left - corner);
      const c = Math.abs(left + up - 2 * corner);
      raw[i] += a <= b && a <= c ? left : b <= c ? up : corner;
    }
  }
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

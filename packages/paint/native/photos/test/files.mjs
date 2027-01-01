// Writes into the files of pictures how the camera was held, and which colors are meant.
import { crc32, deflateSync } from 'node:zlib';

const text = (words) => Buffer.from(words, 'latin1');
/** Numbers of two or four bytes, the larger half first. */
const shorts = (...all) =>
  Buffer.concat(all.map((n) => Buffer.from([n >> 8, n & 255])));
const longs = (...all) =>
  Buffer.concat(all.map((n) => shorts((n >>> 16) & 0xffff, n & 0xffff)));
/** A number with its second half behind the point. */
const fixed = (...all) => longs(...all.map((n) => Math.round(n * 65536)));

/** A PNG with one number for each pixel, from the red of a picture. */
export function grayPng({ width, height, pixels }) {
  const part = (name, body) => {
    const all = Buffer.concat([text(name), body]);
    return Buffer.concat([longs(body.length), all, longs(crc32(all))]);
  };
  const rows = Array.from({ length: height }, (_, y) => {
    const row = pixels.subarray(y * width * 4, (y + 1) * width * 4);
    return Buffer.from([0, ...row.filter((_, i) => i % 4 === 0)]);
  });
  const size = Buffer.concat([
    longs(width, height),
    Buffer.from([8, 0, 0, 0, 0]),
  ]);
  const start = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const all = [
    part('IHDR', size),
    part('IDAT', deflateSync(Buffer.concat(rows))),
    part('IEND', Buffer.alloc(0)),
  ];
  return Buffer.concat([start, ...all]);
}

/** What a camera writes about how it was held, as a number from 1 to 8. Either end of a number can come first. */
export function held(number, isLittle = false) {
  const big = Buffer.concat([
    ...[text('MM'), shorts(42), longs(8), shorts(1)],
    ...[shorts(0x112, 3), longs(1), shorts(number, 0), longs(0)],
  ]);
  if (!isLittle) return big;
  const turn = (from, to) => Buffer.from(big.subarray(from, to)).reverse();
  const sizes = [2, 4, 2, 2, 2, 4, 2, 2, 4];
  let at = 2;
  const numbers = sizes.map((size) => turn(at, (at += size)));
  return Buffer.concat([text('II'), ...numbers]);
}

/** A curve of light in one of the ways that profiles have for that, with about this power. */
function curve(c, power) {
  const a = 1 / 1.055;
  // Where the straight line in the dark meets the rest.
  const start = 0.04045;
  const straight = (a * start + 1 - a) ** power / start;
  return c.pick([
    () =>
      Buffer.concat([
        text('curv'),
        longs(0, 1),
        shorts(Math.round(power * 256), 0),
      ]),
    () => {
      const count = c.pick([2, 17, 256, 1024]);
      const steps = Array.from({ length: count }, (_, i) =>
        Math.round(65535 * (i / (count - 1)) ** power)
      );
      return Buffer.concat([text('curv'), longs(0, count), shorts(...steps)]);
    },
    () => Buffer.concat([text('para'), longs(0), shorts(0, 0), fixed(power)]),
    () =>
      Buffer.concat([
        text('para'),
        longs(0),
        shorts(3, 0),
        fixed(power, a, 1 - a, straight, start),
      ]),
  ])();
}

/** A profile for a screen with other colors than usual, or for pictures in gray. */
export function profile(c, isGray) {
  const power = 1.6 + c.below(100) / 100;
  // What an eye sees of the three colors. Together they are white.
  const white = [0.9642, 1, 0.8249];
  const share = () => 0.15 + c.below(10) / 100;
  const [red, blue] = [
    [0.4 + share(), 0.2 + share() / 4, share() / 10],
    [share(), share() / 3, 0.6 + share()],
  ];
  const green = white.map((all, i) => all - red[i] - blue[i]);
  const seen = (light) =>
    Buffer.concat([text('XYZ '), longs(0), fixed(...light)]);
  const light = curve(c, power);
  const parts = isGray
    ? [['kTRC', light]]
    : [
        ...[
          ['rXYZ', seen(red)],
          ['gXYZ', seen(green)],
          ['bXYZ', seen(blue)],
        ],
        ...['rTRC', 'gTRC', 'bTRC'].map((name) => [name, light]),
      ];
  let at = 128 + 4 + parts.length * 12;
  const list = parts.map(([name, body]) => {
    const line = Buffer.concat([text(name), longs(at, body.length)]);
    at += body.length + (-body.length & 3);
    return line;
  });
  const filled = parts.map(([, body]) =>
    Buffer.concat([body, Buffer.alloc(-body.length & 3)])
  );
  const head = Buffer.concat([
    ...[longs(at), longs(0), longs(0x04000000), text('mntr')],
    ...[text(isGray ? 'GRAY' : 'RGB '), text('XYZ '), Buffer.alloc(12)],
    ...[text('acsp'), Buffer.alloc(28), fixed(...white), Buffer.alloc(48)],
  ]);
  return Buffer.concat([head, longs(parts.length), ...list, ...filled]);
}

const CHUNKS = {
  /** After the two bytes that every JPEG starts with. A profile can come in several pieces. */
  jpeg(file, { exif, icc }) {
    const part = (kind, body) =>
      Buffer.concat([Buffer.from([0xff, kind]), shorts(body.length + 2), body]);
    const parts = exif
      ? [part(0xe1, Buffer.concat([text('Exif\0\0'), exif]))]
      : [];
    if (icc) {
      const half = icc.length > 400 ? Math.ceil(icc.length / 2) : icc.length;
      const pieces = [icc.subarray(0, half), icc.subarray(half)].filter(
        (p) => p.length
      );
      const named = pieces.map((p, i) =>
        part(
          0xe2,
          Buffer.concat([
            text('ICC_PROFILE\0'),
            Buffer.from([i + 1, pieces.length]),
            p,
          ])
        )
      );
      // They say where they belong.
      parts.push(...named.reverse());
    }
    return Buffer.concat([file.subarray(0, 2), ...parts, file.subarray(2)]);
  },
  /** After the part that says how large the picture is. */
  png(file, { exif, icc }) {
    const part = (name, body) => {
      const all = Buffer.concat([text(name), body]);
      return Buffer.concat([longs(body.length), all, longs(crc32(all))]);
    };
    const parts = [];
    if (icc)
      parts.push(
        part('iCCP', Buffer.concat([text('a\0\0'), deflateSync(icc)]))
      );
    if (exif) parts.push(part('eXIf', exif));
    return Buffer.concat([file.subarray(0, 33), ...parts, file.subarray(33)]);
  },
  /** Before the pixels, in the longer form of the format. */
  webp(file, { icc }, [width, height]) {
    if (!icc) return file;
    const less = (n, size) =>
      Buffer.from(
        Array.from({ length: size }, (_, i) => (n >>> (8 * i)) & 255)
      );
    const part = (name, body) =>
      Buffer.concat([
        text(name),
        less(body.length, 4),
        body,
        Buffer.alloc(body.length % 2),
      ]);
    const isLong = file.toString('latin1', 12, 16) === 'VP8X';
    const flags = Buffer.from([0x20 | (isLong ? file[20] : 0), 0, 0, 0]);
    const head = part(
      'VP8X',
      Buffer.concat([flags, less(width - 1, 3), less(height - 1, 3)])
    );
    const body = Buffer.concat([
      text('WEBP'),
      head,
      part('ICCP', icc),
      file.subarray(isLong ? 30 : 12),
    ]);
    return Buffer.concat([text('RIFF'), less(body.length, 4), body]);
  },
};
/** The file of a picture that also says this. */
export const saying = (format, file, what, size) =>
  CHUNKS[format](file, what, size);

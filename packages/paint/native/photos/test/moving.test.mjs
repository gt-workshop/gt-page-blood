// WebPs and PNGs that move, with frames of all sizes and places. Chrome's own decoder says how each picture looks that they
// make, how long it stays and how often all of them are played.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deflateSync } from 'node:zlib';
import { Chance } from '../../../../../tools/bloodjs/test/chance.mts';
import {
  CHROME,
  playwright,
} from '../../../../../tools/bloodjs/test/chrome.mts';
import { native } from '../../../../../tools/bloodjs/test/native.mjs';
import { seedsOr } from '../../../../../tools/bloodjs/test/seeds.mts';
import {
  movingPng,
  movingWebp,
  pngPart,
} from '../../../../../tools/compare/moving.mjs';
import { encode } from '../../../../../tools/compare/picture.mjs';
import { grayPng } from './files.mjs';

/** How far a color may be away, of 256, on a white page. Chrome rounds those that shine through at other places. */
const NEAR = { png: 1, webp: 2 };
/** So many pictures are looked at when they are played for ever. */
const ROUNDS = 2.5;

const played = native(
  `fn answer(question: str) -> str {
    let parts = question.split(" ")
    let file = paint.native.photos.file_in(parts[1]) ?? return "no file"
    let head = paint.native.photos.head_of(file) ?? return "no head"
    let .Some(m) = move paint.native.photos.motion_of(file) else { return "stands still" }
    let out: Vec<str> = ["\${head.width}", "\${head.height}"]
    let now: f64 = 1000.0
    let _ = m.go_on(file, now)
    for _ in 0..(std.num.parse_u32(parts[0]) ?? 0) {
        let p = m.pixels(head.width, head.height)
        if parts.len() == 2 { out.push(std.enc.base64_str(p.pixels, .Standard)) }
        let .Some(at) = m.until() else { break }
        out.push("\${at - now}")
        now = at
        if !m.go_on(file, now) { break }
    }
    std.text.join(out, " ")
}`,
  ['paint.native.photos']
);

/** Blocks of random colors, of which some are seen only in part or not at all. */
function noise(c, width, height) {
  const block = c.pick([1, 3, 8]);
  const across = Math.ceil(width / block);
  const length = across * Math.ceil(height / block);
  const colors = Array.from({ length }, () => [
    ...[c.below(256), c.below(256), c.below(256)],
    c.pick([255, 255, 255, 0, c.below(256)]),
  ]);
  const pixels = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      pixels.set(
        colors[Math.floor(y / block) * across + Math.floor(x / block)],
        (y * width + x) * 4
      );
  return { width, height, pixels };
}

/** A PNG with a few colors that it lists, some of which shine through. Others can't be told from them in the file. */
function listedPng({ width, height, pixels }, colors) {
  const size = Buffer.alloc(13);
  size.writeUInt32BE(width, 0);
  size.writeUInt32BE(height, 4);
  size.set([8, 3, 0, 0, 0], 8);
  const rows = Array.from({ length: height }, (_, y) =>
    Buffer.from([
      0,
      ...Array.from(
        { length: width },
        (_, x) => pixels[(y * width + x) * 4] % colors.length
      ),
    ])
  );
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    pngPart('IHDR', size),
    pngPart('PLTE', Buffer.from(colors.flatMap((rgba) => rgba.slice(0, 3)))),
    pngPart('tRNS', Buffer.from(colors.map((rgba) => rgba[3]))),
    pngPart('IDAT', deflateSync(Buffer.concat(rows))),
    pngPart('IEND', Buffer.alloc(0)),
  ]);
}

/** Lets Chrome write a picture as a WebP. */
async function webp(page, picture, quality) {
  const address = await page.evaluate(
    async ([address, quality]) => {
      const image = new Image();
      image.src = address;
      await image.decode();
      const canvas = document.createElement('canvas');
      [canvas.width, canvas.height] = [image.naturalWidth, image.naturalHeight];
      canvas.getContext('2d').drawImage(image, 0, 0);
      return canvas.toDataURL('image/webp', quality);
    },
    [`data:image/png;base64,${encode(picture).toString('base64')}`, quality]
  );
  return Buffer.from(address.split(',')[1], 'base64');
}

/** A random picture that moves, for a seed. */
async function pictureOf(page, seed) {
  const c = new Chance(seed);
  const format = c.pick(['png', 'webp']);
  const [width, height] = [1 + c.below(40), 1 + c.below(40)];
  const colors = Array.from({ length: 4 }, () => [
    ...[c.below(256), c.below(256), c.below(256)],
    c.pick([255, 255, 0, 100]),
  ]);
  const kind = c.pick([encode, encode, grayPng, (p) => listedPng(p, colors)]);
  const hides = format === 'png' && c.is(0.3);
  const frames = [];
  for (let i = 0; i < 2 + c.below(5); i++) {
    const isWhole = (i === 0 && format === 'png' && !hides) || c.is(0.3);
    const even = (n) => (format === 'webp' ? n - (n % 2) : n);
    const [x, y] = isWhole
      ? [0, 0]
      : [even(c.below(width)), even(c.below(height))];
    const size = isWhole
      ? [width, height]
      : [1 + c.below(width - x), 1 + c.below(height - y)];
    const own = noise(c, ...size);
    frames.push({
      at: [x, y, ...size],
      file:
        format === 'png'
          ? kind(own)
          : await webp(page, own, c.pick([0.8, 1, 1])),
      stays: c.pick([0, 10, 11, 40, 500]),
      after: c.pick(
        format === 'png'
          ? ['stays', 'leaves a hole', 'brings back']
          : ['stays', 'leaves a hole']
      ),
      isOver: c.is(0.6),
    });
  }
  const plays = c.below(4);
  const hidden = hides ? kind(noise(c, width, height)) : undefined;
  const file =
    format === 'png'
      ? movingPng(width, height, frames, { plays, hidden })
      : movingWebp(width, height, frames, { plays });
  return { seed, format, file, size: [width, height] };
}

/** What Chrome's decoder finds in a file: each picture, its time in milliseconds, and how often all of them are played. */
const read = (page, format, file) =>
  page.evaluate(
    async ([type, text]) => {
      const data = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
      const decoder = new ImageDecoder({ type, data });
      await decoder.tracks.ready;
      await decoder.completed;
      const { frameCount, repetitionCount } = decoder.tracks.selectedTrack;
      const frames = [];
      for (let frameIndex = 0; frameIndex < frameCount; frameIndex++) {
        const { image } = await decoder.decode({ frameIndex });
        const canvas = new OffscreenCanvas(image.codedWidth, image.codedHeight);
        const context = canvas.getContext('2d');
        context.fillStyle = 'white';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0);
        const { data } = context.getImageData(
          0,
          0,
          canvas.width,
          canvas.height
        );
        frames.push({ stays: image.duration / 1000, pixels: [...data] });
        image.close();
      }
      return { frames, plays: repetitionCount + 1 };
    },
    [`image/${format}`, file.toString('base64')]
  );

/** What is different between what Chrome plays and our answer. */
function difference({ seed, format, size, theirs }, limit, answer) {
  const named = `SEED=${seed} ${format} ${size.join('x')}`;
  const [width, height, ...rest] = answer.split(' ');
  if (Number(width) !== size[0] || Number(height) !== size[1])
    return `${named}: ${answer.slice(0, 40)}`;
  const { frames, plays } = theirs;
  // JSON has no number for ever.
  const count = Math.min(limit, (plays || Infinity) * frames.length);
  for (let i = 0; i < count; i++) {
    const [pixels, stays] = rest.slice(i * 2);
    const place = `${named}: picture ${i + 1} of ${frames.length}`;
    if (!pixels) return `${place} is missing`;
    const { stays: time, pixels: all } = frames[i % frames.length];
    const isLast = i === count - 1 && count < limit;
    // No browser shows one for only 10 milliseconds.
    if (!isLast && Number(stays) !== (time <= 10 ? 100 : time))
      return `${place} stays ${stays} instead of ${time}`;
    const ours = Buffer.from(pixels, 'base64');
    for (let at = 0; at < ours.length; at++) {
      if (at % 4 === 3) continue;
      const color = 255 + ((ours[at] - 255) * ours[at | 3]) / 255;
      if (Math.abs(Math.round(color) - all[at]) > NEAR[format])
        return `${place} has ${Math.round(color)} instead of ${all[at]} at ${(at >> 2) % size[0]}, ${Math.floor((at >> 2) / size[0])}`;
    }
  }
  return rest.length > count * 2 ? `${named} goes on for too long` : undefined;
}

/** Random pictures, each with what Chrome shows of it. */
async function pictures() {
  const browser = await playwright.chromium.launch({ executablePath: CHROME });
  const all = [];
  try {
    const page = await browser.newPage();
    // Only pages of this computer and safe ones get the decoder.
    await page.route('**/*', (route) =>
      route.fulfill({ contentType: 'text/html', body: '' })
    );
    await page.goto('http://localhost/');
    for (const seed of seedsOr(1, 100)) {
      const one = await pictureOf(page, seed);
      all.push({ ...one, theirs: await read(page, one.format, one.file) });
    }
  } finally {
    await browser.close();
  }
  return all;
}
const question = (limit, format, file) =>
  `${limit} data:image/${format};base64,${file.toString('base64')}`;

/** What the parts of these files are called. */
const PARTS =
  /IHDR|PLTE|tRNS|acTL|fcTL|IDAT|fdAT|IEND|RIFF|VP8X|ANIM|ANMF|ALPH|VP8 |VP8L/g;
/** A file in which a few things were changed by chance, most of them where something is said about the pixels. */
function damaged(c, file) {
  let out = Buffer.from(file);
  const length = file[0] === 0x89 ? 4 : 0;
  for (let i = 0; i <= c.below(3); i++) {
    const starts = [...out.toString('latin1').matchAll(PARTS)].map(
      ({ index }) => index - length
    );
    if (!starts.length) break;
    const from = c.below(starts.length);
    const at = Math.min(c.pick(starts) + c.below(40), out.length - 1);
    const part = Buffer.from(out.subarray(starts[from], starts[from + 1]));
    const [start, end] = [out.subarray(0, at), out.subarray(at)];
    const to = c.pick(starts);
    c.pick([
      () => (out[at] = c.pick([0, 0, 1, 255, c.below(256)])),
      () => (out = start),
      // Something is missing, or a part comes again at another place and says something else.
      () => (out = Buffer.concat([start, end.subarray(c.below(50))])),
      () => {
        part[Math.min(8 + c.below(24), part.length - 1)] = c.pick([0, 1, 200]);
        out = Buffer.concat([out.subarray(0, to), part, out.subarray(to)]);
      },
    ])();
  }
  return out;
}

test('pictures that move', { timeout: 300_000 }, async (t) => {
  const all = await pictures();
  await t.test('look as in Chrome', () => {
    const limits = all.map(({ theirs }) =>
      Math.round(theirs.frames.length * ROUNDS)
    );
    const answers = played(
      all.map(({ format, file }, i) => question(limits[i], format, file))
    );
    const wrong = all
      .map((one, i) => difference(one, limits[i], answers[i]))
      .filter(Boolean);
    if (wrong.length)
      throw new Error(
        `${wrong.length} of ${all.length} pictures:\n  ${wrong.join('\n  ')}`
      );
  });
  await t.test('do no harm when they are broken', () => {
    const questions = all.flatMap(({ seed, format, file }) => {
      const c = new Chance(seed);
      return Array.from(
        { length: 100 },
        () =>
          // They can say that they are very large, so nobody asks for their pixels.
          `${question(4, format, damaged(c, file))} quietly`
      );
    });
    // The program would end at a mistake of its own, and have no answers at all.
    assert.equal(played(questions).length, questions.length);
  });
});

// Pictures of all sizes and formats, shown in Chrome and scaled by ours. Each pixel has to have the same color. Some say
// that the camera was held on its side, or that their colors are those of another screen.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Chance } from '../../../../../tools/bloodjs/test/chance.mts';
import {
  CHROME,
  playwright,
} from '../../../../../tools/bloodjs/test/chrome.mts';
import { native } from '../../../../../tools/bloodjs/test/native.mjs';
import { seedsOr } from '../../../../../tools/bloodjs/test/seeds.mts';
import { decode, encode } from '../../../../../tools/compare/picture.mjs';
import {
  avif,
  grayPng,
  held,
  icon,
  profile,
  saying,
  turnedAvif,
} from './files.mjs';

/** How many pixels of the screen there are to a CSS pixel. */
const SCALE = 2;
/**
 * How far a color may be away, of 256: at a single pixel, and on average. The graphics processor and we cut off what is
 * left of a color at other places. And we find the light and the tints of a photo again in colors that were rounded.
 */
const SHARP = { most: 8, average: 0.6 };
const NEAR = {
  png: SHARP,
  webp: { most: 8, average: 0.7 },
  jpeg: { most: 24, average: 0.7 },
  avif: SHARP,
};
/** Dark colors at the edge of what a screen can show change a lot with the last bit of the others, when a profile is followed. */
const WITH_PROFILE = { most: 40, average: 0.8 };
/**
 * An AVIF goes to the graphics processor as it is in the file, which makes it smaller, follows its profile, and only rounds then.
 * We round in between, and the strange profiles here make more of that. With real ones it is 2 at most.
 */
const AVIF_WITH_PROFILE = { most: 60, average: 4 };
/** Of fewer pixels than these, chance says how far they are away on average. */
const FEW = 300;

const scaled = native(
  `fn pixels_of(file: [u8], width: u32, height: u32) -> Option<image.Image> needs { paint.native.photos.Foreign } {
    if !paint.native.photos.is_avif(file) { return paint.native.photos.pixels_of(file, width, height) }
    if move paint.native.photos.Foreign.read(file, width, height) is .Pixels(i) { .Some(move i) } else { .None }
}
fn answer(question: str) -> str needs { paint.native.photos.Foreign } {
    let parts = question.split(" ")
    let file = paint.native.photos.file_in(parts[2]) ?? return "no file"
    let head = paint.native.photos.head_of(file) ?? return "no head"
    let (width, height) = (std.num.parse_u32(parts[0]) ?? 0, std.num.parse_u32(parts[1]) ?? 0)
    // The place of one that can't be read stays empty.
    let out = pixels_of(file, width, height) ?? image.Image {
        w: width, h: height, pixels: Vec.filled(width.to_u64() * height.to_u64() * 4, 0)
    }
    "\${head.width} \${head.height} \${std.enc.base64_str(out.pixels, .Standard)}"
}`,
  ['paint.native.photos'],
  [],
  ['paint.native.photos.System', 'paint.native.photos.BySystem']
);

/**
 * Blocks of random colors, which show every mistake in the scaling. In photos, tints only change slowly here. Beside other
 * tints, light can be brighter than a screen shows, and we don't find it again in such colors as they were read.
 */
function noise(c, [width, height], isPhoto, block = c.pick([1, 1, 2, 5])) {
  const across = Math.ceil(width / block);
  const tint = [c.below(60), c.below(60), c.below(60)];
  const color = (_, i) => {
    if (!isPhoto) return [c.below(256), c.below(256), c.below(256)];
    const light = c.below(196);
    return tint.map((by) => light + Math.round((by * (i % across)) / across));
  };
  const length = across * Math.ceil(height / block);
  const colors = Array.from({ length }, color);
  const shines = c.below(3) === 0;
  const alphas = colors.map(() => (shines ? c.below(256) : 255));
  const pixels = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = Math.floor(y / block) * across + Math.floor(x / block);
      pixels.set([...colors[i], alphas[i]], (y * width + x) * 4);
    }
  return { width, height, pixels };
}

/**
 * Draws a picture in Chrome, and lets it write the file in another format. With a quality of 1, each pixel of a photo has
 * tints of its own, and WebP keeps every color. Otherwise four pixels share their tints.
 */
const convert = (page, address, format, quality) =>
  page.evaluate(
    async ([address, format, quality]) => {
      const image = new Image();
      image.src = address;
      await image.decode();
      const canvas = document.createElement('canvas');
      [canvas.width, canvas.height] = [image.naturalWidth, image.naturalHeight];
      const context = canvas.getContext('2d');
      context.fillStyle = 'white';
      if (format === 'jpeg')
        context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0);
      return canvas.toDataURL(`image/${format}`, quality);
    },
    [address, format, quality]
  );

const inAddress = (format, file) =>
  `data:image/${format};base64,${file.toString('base64')}`;
const fileIn = (address) => Buffer.from(address.split(',')[1], 'base64');

/** A random picture for a seed, as wide as a document or in any other size. */
async function pictureOf(page, seed) {
  const c = new Chance(seed);
  const size = [
    1 + c.below(c.pick([60, 1500, 3000])),
    1 + c.below(c.pick([60, 900])),
  ];
  const format = c.pick(['png', 'png', 'jpeg', 'webp']);
  const isGray = format === 'png' && c.below(5) === 0;
  const own = noise(c, size, format === 'jpeg');
  const png = inAddress('png', isGray ? grayPng(own) : encode(own));
  const quality = c.pick([0.9, 0.9, 1]);
  const plain =
    format === 'png' ? png : await convert(page, png, format, quality);
  const side = c.below(3) ? 0 : 1 + c.below(8);
  const exif = side ? held(side, c.below(2) === 1) : undefined;
  const icc = c.below(3) ? undefined : profile(c, isGray);
  const file = saying(format, fileIn(plain), { exif, icc }, size);
  const address = inAddress(format, file);
  const width = c.pick([624, 1 + c.below(700)]);
  // Chrome turns no WebP. Some are given another shape, as far as anybody would.
  const isTurned = side > 4 && format !== 'webp';
  const even = width * (isTurned ? size[0] / size[1] : size[1] / size[0]);
  const height = Math.round(c.pick([even, (even * (50 + c.below(150))) / 100]));
  const shown = [width, Math.max(1, Math.min(480, height))];
  const says = [
    isGray && 'gray',
    format !== 'png' && `quality ${quality}`,
    side && `held ${side}`,
    icc && 'profile',
  ];
  return { seed, format, says, address, shown };
}

/** A random icon, with a few pictures. Everybody calls it a PNG, because documents have no icons. */
async function iconOf(_, seed) {
  const c = new Chance(seed);
  const edge = () => 1 + c.below(c.pick([16, 48, 256]));
  const pictures = Array.from({ length: 1 + c.below(3) }, () => {
    const own = noise(c, [edge(), edge()], false);
    return { ...own, png: encode(own) };
  });
  const address = inAddress('png', icon(c, pictures));
  const shown = [1 + c.below(300), 1 + c.below(300)];
  return { seed, format: 'png', says: ['icon'], address, shown };
}

/** A random AVIF of a photo, maybe turned. Everybody calls it a PNG, because documents take none that says what it is. */
async function avifOf(_, seed) {
  const c = new Chance(seed);
  const size = [16 + c.below(1000), 16 + c.below(600)];
  const own = noise(c, size, true, c.pick([2, 4, 8]));
  const [kind, way] = c.pick([
    ['irot', 0],
    ['irot', c.below(4)],
    ['imir', c.below(2)],
  ]);
  const icc = c.below(3) ? undefined : profile(c, false);
  const png = saying('png', encode(own), { icc }, size);
  const file = turnedAvif(avif(png, c.pick([80, 95])), kind, way);
  const [across, down] = kind === 'irot' && way % 2 ? size.toReversed() : size;
  const width = c.pick([624, 1 + c.below(700)]);
  const height = Math.round((width * down) / across);
  const shown = [width, Math.max(1, Math.min(480, height))];
  const says = [`${kind} ${way}`, icc && 'profile'];
  return { seed, format: 'avif', says, address: inAddress('png', file), shown };
}

/**
 * A random PNG without its end, as far as it has some of its pixels. No row is like the one before. Otherwise the last bits
 * can be a whole row, and now and then Chrome leaves that out.
 */
async function cutOf(page, seed) {
  const c = new Chance(seed);
  const own = noise(c, [1 + c.below(300), 1 + c.below(300)], false, 1);
  const plain = inAddress('png', c.below(4) ? encode(own) : grayPng(own));
  // Chrome writes what differs from the pixels beside and above them, in several parts.
  const whole = c.below(2) ? plain : await convert(page, plain, 'png');
  const file = fileIn(whole);
  const start = file.indexOf('IDAT') + 4;
  const end = start + c.below(file.length - start);
  const address = inAddress('png', file.subarray(0, end));
  const shown = [own.width, own.height].map((edge) =>
    Math.ceil((edge * (20 + c.below(100))) / 100)
  );
  const says = [`${end} of ${file.length} bytes`];
  return { seed, format: 'png', says, address, shown };
}

/** Shows a picture on a white page, and gives its pixels and how large it is by itself. */
async function screenshot(page, { address, shown }) {
  await page.setContent('<body style="margin: 0; background: white">');
  const size = await page.evaluate(
    async ([src, size]) => {
      const image = new Image(...size);
      image.style = 'position: absolute; left: 8px; top: 8px';
      // Not with `decode()`, which keeps the picture in its full size, and Chrome then scales that one.
      image.decoding = 'sync';
      await new Promise((done) => {
        image.onload = done;
        image.src = src;
      });
      document.body.append(image);
      const frame = () => new Promise(requestAnimationFrame);
      await frame();
      await frame();
      return [image.naturalWidth, image.naturalHeight];
    },
    [address, shown]
  );
  const [width, height] = shown;
  const clip = { x: 8, y: 8, width, height };
  const shot = decode(await page.screenshot({ clip, scale: 'device' }));
  return { size, theirs: shot.pixels };
}

/** What is different between a picture in Chrome and our answer, if that can be seen. */
function difference({ seed, format, says, size, shown, theirs }, answer) {
  const what = [format, ...says.filter(Boolean)].join(', ');
  const named = `SEED=${seed} ${what}, ${size.join('x')} as ${shown.join('x')}`;
  const [width, height, pixels] = answer.split(' ');
  if (!pixels || Number(width) !== size[0] || Number(height) !== size[1])
    return `${named}: ${answer.slice(0, 40)}`;
  const ours = Buffer.from(pixels, 'base64');
  let [most, sum] = [0, 0];
  for (let i = 0; i < ours.length; i++) {
    if (i % 4 === 3) continue;
    // Ours lies on a white page too.
    const color = 255 + ((ours[i] - 255) * ours[i | 3]) / 255;
    const by = Math.abs(Math.round(color) - theirs[i]);
    most = Math.max(most, by);
    sum += by;
  }
  const average = sum / ((ours.length * 3) / 4);
  const said = `${named}: by ${most} at most, ${average.toFixed(3)} on average`;
  if (process.env.SHOW) console.log(said);
  const followed = format === 'avif' ? AVIF_WITH_PROFILE : WITH_PROFILE;
  const near = says.includes('profile') ? followed : NEAR[format];
  const isFar = average > near.average && ours.length / 4 >= FEW;
  return most > near.most || isFar ? said : undefined;
}

/** Shows the pictures of these seeds in Chrome, and compares them with ours. */
async function compare(seeds, makeOne) {
  const browser = await playwright.chromium.launch({
    executablePath: CHROME,
    args: [`--force-device-scale-factor=${SCALE}`, '--window-size=1400,1000'],
  });
  const all = [];
  try {
    const page = await browser.newPage({ viewport: null });
    for (const seed of seeds) {
      const one = await makeOne(page, seed);
      all.push({ ...one, ...(await screenshot(page, one)) });
    }
  } finally {
    await browser.close();
  }
  const answers = scaled(
    all.map(({ shown: [width, height], address }) =>
      [width * SCALE, height * SCALE, address].join(' ')
    )
  );
  const wrong = all
    .map((one, i) => difference(one, answers[i]))
    .filter(Boolean);
  if (wrong.length)
    throw new Error(
      `${wrong.length} of ${all.length} pictures:\n  ${wrong.join('\n  ')}`
    );
}

test('pictures look as in Chrome', { timeout: 300_000 }, () =>
  compare(seedsOr(1, 40), pictureOf)
);
test('icons look as in Chrome', { timeout: 300_000 }, () =>
  compare(seedsOr(1, 40), iconOf)
);
test(
  'AVIF pictures look as in Chrome',
  {
    timeout: 300_000,
    skip: process.platform !== 'darwin' && 'only a Mac writes them',
  },
  () => compare(seedsOr(1, 20), avifOf)
);
test('PNGs without their end look as in Chrome', { timeout: 300_000 }, () =>
  compare(seedsOr(1, 40), cutOf)
);
test('broken icons and PNGs do no harm', () => {
  const questions = seedsOr(1, 4000).map((seed) => {
    const c = new Chance(seed);
    const own = noise(c, [1 + c.below(20), 1 + c.below(20)], false);
    const png = encode(own);
    const file = Buffer.from(c.below(2) ? png : icon(c, [{ ...own, png }]));
    // What they say about themselves is in the first 62 bytes.
    for (let i = 0; i <= c.below(3); i++)
      file[c.below(62)] = c.pick([0, 1, 255, c.below(256)]);
    const end = c.below(3) ? file.length : c.below(file.length);
    return `20 20 ${inAddress('png', file.subarray(0, end))}`;
  });
  // The program would end at a mistake of its own, and have no answers at all.
  assert.equal(scaled(questions).length, questions.length);
});

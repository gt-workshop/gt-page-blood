// Pictures of all sizes and formats, shown in Chrome and scaled by ours. Each pixel has to have the same color.
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { decode, encode } from '../../../../../tools/compare/picture.mjs';
import { native } from '../../../../../tools/bloodjs/test/native.mjs';
import { Chance } from '../../../../highlight/test/chance.mjs';

const seed = Number(process.env.SEED ?? Math.floor(Math.random() * 2 ** 32));
const TIMES = Number(process.env.TIMES ?? 1);
console.log(`SEED=${seed}`);
/** How many pixels of the screen there are to a CSS pixel. */
const SCALE = 2;
/**
 * How far off a pixel may be, and all of them on average. The graphics processor and we cut off what is left of a color at
 * other places. Files of photos keep only a quarter of the colors, which the processor spreads in its own way.
 */
const NEAR = { png: [6, 1], webp: [6, 1], jpeg: [40, 1] };

const scaled = native(
  `fn answer(question: str) -> str {
    let parts = question.split(" ")
    let file = paint.native.photos.file_in(parts[2]) ?? return "no file"
    let head = paint.native.photos.head_of(file) ?? return "no head"
    let (width, height) = (std.num.parse_u32(parts[0]) ?? 0, std.num.parse_u32(parts[1]) ?? 0)
    let out = paint.native.photos.pixels_of(file, width, height) ?? return "broken"
    "\${head.width} \${head.height} \${std.enc.base64_str(out.pixels, .Standard)}"
}`,
  ['paint.native.photos']
);

/** Blocks of random colors, which show every mistake in the scaling. In photos, colors only change slowly here. */
function noise(c, width, height, isPhoto) {
  const block = c.pick([1, 1, 2, 5]);
  const across = Math.ceil(width / block);
  const tint = [c.below(60), c.below(60), c.below(60)];
  const colors = Array.from(
    { length: across * Math.ceil(height / block) },
    (_, i) => {
      if (!isPhoto) return [c.below(256), c.below(256), c.below(256)];
      const light = c.below(196);
      return tint.map((by) => light + Math.round((by * (i % across)) / across));
    }
  );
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

/** Draws a picture in Chrome, and lets it write the file in another format. */
const convert = (page, address, format) =>
  page.evaluate(
    async ([address, format]) => {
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
      return canvas.toDataURL(`image/${format}`, 0.9);
    },
    [address, format]
  );

/** A picture of ours on a white page. */
function onWhite(pixels) {
  const out = Buffer.from(pixels);
  for (let i = 0; i < out.length; i += 4)
    for (let c = 0; c < 3; c++)
      out[i + c] = Math.round(255 + ((out[i + c] - 255) * pixels[i + 3]) / 255);
  return out;
}

test('pictures look as in Chrome', { timeout: 300_000 }, async () => {
  const require = createRequire(
    new URL('../../../../../apps/web/package.json', import.meta.url)
  );
  const browser = await require('playwright-core').chromium.launch({
    channel: 'chrome',
    args: [`--force-device-scale-factor=${SCALE}`, '--window-size=1400,1000'],
  });
  try {
    const page = await browser.newPage({ viewport: null });
    const shown = [];
    for (let i = 0; i < 40 * TIMES; i++) {
      const own = (seed + i * 7919) >>> 0;
      const c = new Chance(own);
      const size = [
        1 + c.below(c.pick([60, 1500, 3000])),
        1 + c.below(c.pick([60, 900])),
      ];
      const format = c.pick(['png', 'png', 'jpeg', 'webp']);
      const png = `data:image/png;base64,${encode(noise(c, ...size, format === 'jpeg')).toString('base64')}`;
      await page.setContent('<body style="margin: 0; background: white">');
      const address = format === 'png' ? png : await convert(page, png, format);
      // As wide as a document, or in any other size.
      const width = c.pick([624, 1 + c.below(700)]);
      const height = Math.max(
        1,
        Math.min(
          480,
          c.pick([Math.round((width * size[1]) / size[0]), 1 + c.below(400)])
        )
      );
      await page.evaluate(
        async ([src, width, height]) => {
          const image = new Image(width, height);
          image.style = 'position: absolute; left: 8px; top: 8px';
          // Not with `decode()`, which keeps the picture in its full size, and Chrome then scales that one.
          image.decoding = 'sync';
          await new Promise((done) => {
            image.onload = done;
            image.src = src;
          });
          document.body.append(image);
          await new Promise((done) =>
            requestAnimationFrame(() => requestAnimationFrame(done))
          );
        },
        [address, width, height]
      );
      const clip = { x: 8, y: 8, width, height };
      shown.push({
        own,
        format,
        size,
        width: width * SCALE,
        height: height * SCALE,
        address,
        theirs: decode(await page.screenshot({ clip, scale: 'device' })),
      });
    }
    const answers = scaled(
      shown.map(({ width, height, address }) => `${width} ${height} ${address}`)
    );
    const wrong = [];
    for (const [i, one] of shown.entries()) {
      const { own, format, size, width, height, theirs } = one;
      const named = `SEED=${own} ${format} ${size.join('x')} as ${width}x${height}`;
      const [w, h, pixels] = answers[i].split(' ');
      if (!pixels || Number(w) !== size[0] || Number(h) !== size[1]) {
        wrong.push(`${named}: ${answers[i].slice(0, 40)}`);
        continue;
      }
      const ours = onWhite(Buffer.from(pixels, 'base64'));
      let [most, sum] = [0, 0];
      for (let k = 0; k < ours.length; k++) {
        const by = Math.abs(ours[k] - theirs.pixels[k]);
        if (k % 4 === 3) continue;
        most = Math.max(most, by);
        sum += by;
      }
      const average = (sum / ours.length) * (4 / 3);
      const told = `${named}: by ${most} at most, ${average.toFixed(3)} on average`;
      if (process.env.SHOW) console.log(told);
      // In a picture that gets many times smaller in one direction only, the processor is a little beside each place.
      const by = [size[0] / width, size[1] / height];
      const beside = Math.min(...by) > 1 ? 0 : Math.max(...by);
      const [near, nearOnAverage] = NEAR[format];
      if (most > near + beside || average > nearOnAverage + beside / 20)
        wrong.push(told);
    }
    if (wrong.length)
      throw new Error(
        `${wrong.length} of ${shown.length} pictures:\n  ${wrong.join('\n  ')}`
      );
  } finally {
    await browser.close();
  }
});

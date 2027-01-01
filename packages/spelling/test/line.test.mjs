// The red line below random words, pixel by pixel, beside the one that Chrome draws on a Mac for `spelling-error` in a
// highlight, which is how it draws the line below a wrong word there.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from '../../../tools/bloodjs/test/build.mjs';
import { openChrome } from '../../lines/native/test/chrome.mjs';

const { fast } = await build(
  String.raw`
/// What the line is made of: the sides of each dot or square and how round it is, and from where on they are seen.
pub fn line(left: f64, right: f64, baseline: f64, scale: f64) -> Vec<Vec<f64>> {
    let c = paint.Canvas.new()
    spelling.underline_at(mut c, left * scale, right * scale, baseline * scale, scale)
    let out: Vec<Vec<f64>> = []
    let from = 0.0
    for m in c.marks {
        if m is .Clip(k) { from = k.at.x }
        if m is .Fill(f) { out.push([f.at.x, f.at.y, f.at.right(), f.at.bottom(), f.corners.top_left, from]) }
    }
    out
}`,
  ['paint', 'spelling'],
  { onlyFast: true }
);

const seed =
  Number(process.env.SEED ?? Math.floor(Math.random() * 2 ** 32)) >>> 0;
console.log(`SEED=${seed}`);
let state = seed;
const random = () => {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return state / 2 ** 32;
};

/** Words at random places, each in a row of its own. */
const ROW = 26;
const words = () =>
  Array.from({ length: 30 }, (_, i) => ({
    text: Array.from(
      { length: 1 + Math.floor(random() * (i % 3 ? 6 : 24)) },
      () => 'iltmwao'[Math.floor(random() * 7)]
    ).join(''),
    x: 20 + random() * 3,
    y: 10 + i * ROW + random(),
    size: 9 + Math.floor(random() * 10),
  }));

/** Runs in the page. Draws the lines of these words without their letters, and says where each of them is. */
function put(all) {
  const style = document.createElement('style');
  style.textContent =
    '::highlight(wrong) { text-decoration-line: spelling-error }';
  document.head.replaceChildren(style);
  const root = document.getElementById('it');
  root.replaceChildren();
  const wrong = new Highlight();
  CSS.highlights.set('wrong', wrong);
  return all.map(({ text, x, y, size }) => {
    const row = document.createElement('div');
    row.style.cssText = `position: absolute; left: ${x}px; top: ${y}px; font: ${size}px 'Katagami Text'; white-space: pre; color: transparent`;
    const foot = document.createElement('span');
    foot.style.cssText = 'display: inline-block; width: 0; height: 0';
    row.append(text, foot);
    root.append(row);
    const word = new Range();
    word.selectNodeContents(row.firstChild);
    wrong.add(word);
    const { left, right } = word.getBoundingClientRect();
    return { left, right, baseline: foot.getBoundingClientRect().bottom };
  });
}
/** Runs in the page. How much of each pixel of a picture is covered with red, from 0 to 1, row by row. */
async function reds(png, blue) {
  const data = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
  const image = await createImageBitmap(new Blob([data]));
  const c = new OffscreenCanvas(image.width, image.height).getContext('2d');
  c.drawImage(image, 0, 0);
  const all = c.getImageData(0, 0, image.width, image.height).data;
  const out = [];
  for (let i = 2; i < all.length; i += 4) out.push((255 - all[i]) / blue);
  return { width: image.width, height: image.height, out };
}

/** How much of each pixel in its box a dot or square covers, by `x,y`. */
const PARTS = 8;
function covered([left, top, right, bottom, radius, from], scale) {
  const isIn = (x, y) => {
    if (x < Math.max(left, from) || x > right || y < top || y > bottom)
      return false;
    const dx = Math.max(left + radius - x, x - right + radius, 0);
    const dy = Math.max(top + radius - y, y - bottom + radius, 0);
    return dx * dx + dy * dy <= radius * radius;
  };
  const out = new Map();
  for (let y = Math.floor(top * scale); y < bottom * scale; y++)
    for (let x = Math.floor(left * scale); x < right * scale; x++) {
      let count = 0;
      for (let n = 0; n < PARTS ** 2; n++) {
        const px = x + ((n % PARTS) + 0.5) / PARTS;
        const py = y + (Math.floor(n / PARTS) + 0.5) / PARTS;
        if (isIn(px / scale, py / scale)) count++;
      }
      out.set(`${x},${y}`, count / PARTS ** 2);
    }
  return out;
}
/** How much red there is in some pixels, and where its middle is. */
function sum(all) {
  let [red, x, y] = [0, 0, 0];
  for (const [at, part] of all) {
    const [px, py] = at.split(',').map(Number);
    red += part;
    x += part * px;
    y += part * py;
  }
  return { red, x: x / red, y: y / red };
}
/**
 * What is different, or nothing. Chrome rounds how much of a pixel a small dot covers, so that the dot gets lighter and its
 * middle moves a little.
 */
function difference(chrome, shapes, scale) {
  const ours = shapes.map((shape) => covered(shape, scale));
  const all = new Map(ours.flatMap((dot) => [...dot]));
  for (const at of new Set([...chrome.keys(), ...all.keys()])) {
    const [a, b] = [chrome.get(at) ?? 0, all.get(at) ?? 0];
    if (Math.abs(a - b) > 0.55) return `pixel ${at}: Chrome ${a}, ours ${b}`;
  }
  for (const dot of ours) {
    const [a, b] = [
      sum(Array.from(dot.keys(), (at) => [at, chrome.get(at) ?? 0])),
      sum(dot),
    ];
    if (
      Math.abs(a.red - b.red) > b.red * 0.3 ||
      Math.hypot(a.x - b.x, a.y - b.y) > 0.3
    )
      return `a dot: Chrome ${JSON.stringify(a)}, ours ${JSON.stringify(b)}`;
  }
}

/** How the lines of some new words differ from Chrome's. */
async function wrongLines(page, scale) {
  const all = words();
  const places = await page.evaluate(put, all);
  assert.equal(places.length, all.length);
  const size = { width: 420, height: 20 + all.length * ROW };
  const png = await page.screenshot({ clip: { x: 0, y: 0, ...size } });
  // Red has 48 of 255 parts of blue in it, and three quarters of it are seen.
  const { width, out } = await page.evaluate(
    `(${reds})(${JSON.stringify(png.toString('base64'))}, ${((255 - 48) * 191) / 255})`
  );
  return places.flatMap(({ left, right, baseline }, i) => {
    const chrome = new Map();
    const top = Math.floor((baseline - 4) * scale);
    for (let y = top; y < top + 12 * scale; y++)
      for (let x = 0; x < width; x++)
        if (out[y * width + x] > 0) chrome.set(`${x},${y}`, out[y * width + x]);
    const shapes = fast.line(left, right, baseline, scale);
    const found = difference(chrome, shapes, scale);
    return found ? [`${all[i].text} from ${left} to ${right}: ${found}`] : [];
  });
}

for (const scale of [1, 1.5, 2, 3])
  test(`with ${scale} pixels to a CSS pixel`, async () => {
    const { page, close } = await openChrome(scale);
    try {
      const wrong = [];
      for (let i = 0; i < 5; i++)
        wrong.push(...(await wrongLines(page, scale)));
      assert.deepEqual(wrong, []);
    } finally {
      await close();
    }
  });

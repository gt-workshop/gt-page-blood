// same.mjs ONE OTHER: whether all pictures of our window in both folders are the same, pixel by pixel.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { join } from 'node:path';
function read(file) {
  const all = readFileSync(file);
  let at = 8, width, height, kind;
  const data = [];
  while (at < all.length) {
    const size = all.readUInt32BE(at), name = all.toString('latin1', at + 4, at + 8), body = all.subarray(at + 8, at + 8 + size);
    if (name === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); kind = body[9]; }
    if (name === 'IDAT') data.push(body);
    at += 12 + size;
  }
  const each = kind === 6 ? 4 : 3, raw = inflateSync(Buffer.concat(data)), row = width * each, out = Buffer.alloc(row * height);
  for (let y = 0; y < height; y++) {
    const how = raw[y * (row + 1)];
    for (let x = 0; x < row; x++) {
      const v = raw[y * (row + 1) + 1 + x], a = x >= each ? out[y * row + x - each] : 0, b = y ? out[(y - 1) * row + x] : 0, c = x >= each && y ? out[(y - 1) * row + x - each] : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      out[y * row + x] = (v + [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][how]) & 255;
    }
  }
  return { width, height, each, out };
}
const [one, other] = process.argv.slice(2);
const names = readdirSync(one, { recursive: true }).filter((n) => n.endsWith('.native.png')).sort();
let same = 0, missing = 0; const worse = [];
for (const name of names) {
  if (!existsSync(join(other, name))) { missing++; continue; }
  const a = read(join(one, name)), b = read(join(other, name));
  if (a.width !== b.width || a.height !== b.height) { worse.push([Infinity, 0, name, 'another size']); continue; }
  let count = 0, most = 0, place = '';
  const by = {};
  for (let i = 0; i < a.out.length; i += a.each) {
    const d = Math.max(Math.abs(a.out[i] - b.out[i]), Math.abs(a.out[i + 1] - b.out[i + 1]), Math.abs(a.out[i + 2] - b.out[i + 2]));
    if (!d) continue;
    count++;
    by[d] = (by[d] ?? 0) + 1;
    if (d > most) { most = d; const pixel = i / a.each; place = `${pixel % a.width},${Math.floor(pixel / a.width)}`; }
  }
  if (count) worse.push([most, count, name, `most at ${place}: ${JSON.stringify(by).slice(0, 120)}`]); else same++;
}
console.log(`PICTURES ${names.length}: ${same} the same, ${worse.length} differ, ${missing} only in one`);
for (const [most, count, name, text] of worse.sort((p, q) => q[0] - p[0] || q[1] - p[1]).slice(0, 40)) console.log(`  by ${most} in ${count} pixels  ${name}  ${text}`);

/** The icon of the app, in the form that each system wants. */
import { execFileSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import { publicFiles } from './folders.ts';

const svg = () =>
  '<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024">' +
  '<rect x="60" y="60" width="904" height="904" fill="#ffffff" rx="204"/>' +
  readFileSync(join(publicFiles, 'gt-logo.svg'), 'utf8').replace(
    '<svg ',
    '<svg x="186" y="186" width="652" height="652" '
  ) +
  '</svg>';

function draw(size: number) {
  const options = { fitTo: { mode: 'width', value: size } } as const;
  return new Resvg(svg(), options).render();
}
const png = (size: number) => draw(size).asPng();

/** Writes an icon as `GT.icns`, `GT.ico` or `GT.png`, by the ending of the path. */
export function writeIcon(path: string) {
  mkdirSync(dirname(path), { recursive: true });
  if (path.endsWith('.icns')) writeIcns(path);
  else writeFileSync(path, path.endsWith('.ico') ? ico() : png(512));
  return path;
}

function writeIcns(path: string) {
  // The tool wants a folder with this ending.
  const work = mkdtempSync(join(tmpdir(), 'gt-page-icon-'));
  const folder = join(work, 'GT.iconset');
  mkdirSync(folder);
  for (const size of [16, 32, 128, 256, 512]) {
    writeFileSync(join(folder, `icon_${size}x${size}.png`), png(size));
    writeFileSync(join(folder, `icon_${size}x${size}@2x.png`), png(size * 2));
  }
  execFileSync('iconutil', ['-c', 'icns', '-o', path, folder]);
  rmSync(work, { recursive: true });
}

/** An icon for Windows, with a picture for each size in which it is shown: in a title, in the taskbar and on the desktop. */
function ico() {
  const pictures = [16, 20, 24, 32, 40, 48, 64, 256].map((size) => ({
    size,
    data: size < 256 ? bitmap(size) : png(size),
  }));
  const head = Buffer.alloc(6 + 16 * pictures.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(pictures.length, 4);
  let end = head.length;
  for (const [i, { size, data }] of pictures.entries()) {
    const at = 6 + 16 * i;
    // A zero stands for 256.
    head.writeUInt8(size % 256, at);
    head.writeUInt8(size % 256, at + 1);
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(data.length, at + 8);
    head.writeUInt32LE(end, at + 12);
    end += data.length;
  }
  return Buffer.concat([head, ...pictures.map(({ data }) => data)]);
}

/** A small picture as Windows wants it: the lowest row first, and room for a mask that nobody needs. */
function bitmap(size: number) {
  const head = Buffer.alloc(40);
  head.writeUInt32LE(head.length, 0);
  head.writeInt32LE(size, 4);
  head.writeInt32LE(size * 2, 8);
  head.writeUInt16LE(1, 12);
  head.writeUInt16LE(32, 14);
  const { pixels } = draw(size);
  const colors = Buffer.alloc(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const from = i * 4;
    const to = ((size - 1 - Math.floor(i / size)) * size + (i % size)) * 4;
    const alpha = pixels[from + 3]!;
    // What comes from the drawing is as dark as it is transparent.
    for (const part of [0, 1, 2])
      colors[to + part] =
        alpha && Math.round((pixels[from + 2 - part]! * 255) / alpha);
    colors[to + 3] = alpha;
  }
  return Buffer.concat([
    head,
    colors,
    Buffer.alloc(Math.ceil(size / 32) * 4 * size),
  ]);
}

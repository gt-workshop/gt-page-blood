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

function png(size: number) {
  const options = { fitTo: { mode: 'width', value: size } } as const;
  return new Resvg(svg(), options).render().asPng();
}

/** Writes an icon as `GT.icns`, `GT.ico` or `GT.png`, by the ending of the path. */
export function writeIcon(path: string) {
  mkdirSync(dirname(path), { recursive: true });
  if (path.endsWith('.icns')) writeIcns(path);
  else writeFileSync(path, path.endsWith('.ico') ? ico(png(256)) : png(512));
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

/** An icon for Windows with one picture of 256 × 256 pixels. */
function ico(picture: Buffer) {
  const head = Buffer.alloc(22);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(1, 4);
  head.writeUInt16LE(1, 10);
  head.writeUInt16LE(32, 12);
  head.writeUInt32LE(picture.length, 14);
  head.writeUInt32LE(head.length, 18);
  return Buffer.concat([head, picture]);
}

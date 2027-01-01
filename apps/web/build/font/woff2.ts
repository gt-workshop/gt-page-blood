/** Reads and writes fonts as WOFF2: https://www.w3.org/TR/WOFF2 */
import { brotliCompressSync, brotliDecompressSync, constants } from 'node:zlib';

export type Font = { flavor: number; tables: Table[] };
export type Table = {
  name: string;
  /** How WOFF2 has changed what is in the table. */
  version: number;
  /** How long it was before that. */
  size: number;
  data: Buffer;
};

const SIGNATURE = 0x774f4632;
const HEADER = 48;
/** The tables that a file names by their number in this list. */
const KNOWN =
  'cmap head hhea hmtx maxp name OS/2 post cvt_ fpgm glyf loca prep CFF_ VORG EBDT EBLC gasp hdmx kern LTSH PCLT VDMX vhea vmtx BASE GDEF GPOS GSUB EBSC JSTF MATH CBDT CBLC COLR CPAL SVG_ sbix acnt avar bdat bloc bsln cvar fdsc feat fmtx fvar gvar hsty just lcar mort morx opbd prop trak Zapf Silf Glat Gloc Feat Sill'
    .split(' ')
    .map((name) => name.replace('_', ' '));
const OTHER = 63;

const isChanged = (name: string, version: number) =>
  name === 'glyf' || name === 'loca' ? version === 0 : version !== 0;

export function readFont(file: Buffer): Font {
  if (file.readUInt32BE(0) !== SIGNATURE) throw new Error('This isn’t WOFF2');
  let at = HEADER;
  const number = () => {
    let value = 0;
    for (;;) {
      const byte = file[at++]!;
      value = value * 128 + (byte & 127);
      if (byte < 128) return value;
    }
  };
  const heads = Array.from({ length: file.readUInt16BE(12) }, () => {
    const flags = file[at++]!;
    const known = flags & OTHER;
    const name =
      known === OTHER ? file.toString('latin1', at, (at += 4)) : KNOWN[known]!;
    const version = flags >> 6;
    const size = number();
    const length = isChanged(name, version) ? number() : size;
    return { name, version, size, length };
  });
  const all = brotliDecompressSync(
    file.subarray(at, at + file.readUInt32BE(20))
  );
  let start = 0;
  const tables = heads.map(({ length, ...head }) => ({
    ...head,
    data: all.subarray(start, (start += length)),
  }));
  return { flavor: file.readUInt32BE(4), tables };
}

export function writeFont({ flavor, tables }: Font): Buffer {
  const number = (value: number): number[] =>
    value < 128
      ? [value]
      : [
          ...number(Math.floor(value / 128)).map((byte) => byte | 128),
          value % 128,
        ];
  const heads = tables.flatMap(({ name, version, size, data }) => {
    const known = KNOWN.indexOf(name);
    return [
      (version << 6) | (known < 0 ? OTHER : known),
      ...(known < 0 ? Buffer.from(name, 'latin1') : []),
      ...number(size),
      ...(isChanged(name, version) ? number(data.length) : []),
    ];
  });
  const packed = brotliCompressSync(
    Buffer.concat(tables.map(({ data }) => data)),
    {
      params: {
        [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY,
        [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_FONT,
      },
    }
  );
  const end = HEADER + heads.length + packed.length;
  const file = Buffer.alloc(round(end));
  file.writeUInt32BE(SIGNATURE, 0);
  file.writeUInt32BE(flavor, 4);
  file.writeUInt32BE(file.length, 8);
  file.writeUInt16BE(tables.length, 12);
  const whole = tables.reduce((sum, { size }) => sum + 16 + round(size), 12);
  file.writeUInt32BE(whole, 16);
  file.writeUInt32BE(packed.length, 20);
  file.set(heads, HEADER);
  file.set(packed, HEADER + heads.length);
  return file;
}
/** Everything in a font begins after a multiple of four bytes. */
const round = (length: number) => Math.ceil(length / 4) * 4;

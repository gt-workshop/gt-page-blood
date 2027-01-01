// Damages fonts at random.
import { brotliCompressSync, brotliDecompressSync, constants } from 'node:zlib';

/** The tables that a WOFF2 file only gives a number. It says the names of all others. */
const KNOWN =
  'cmap head hhea hmtx maxp name OS/2 post cvt fpgm glyf loca prep CFF VORG EBDT EBLC gasp hdmx kern LTSH PCLT VDMX vhea vmtx BASE GDEF GPOS GSUB EBSC JSTF MATH CBDT CBLC COLR CPAL SVG sbix acnt avar bdat bloc bsln cvar fdsc feat fmtx fvar gvar hsty just lcar mort morx opbd prop trak'.split(
    ' '
  );
/** What these say about the shapes of letters is packed once more. */
const SHAPES = new Set(['glyf', 'loca']);

/** Where each table is in what the file has packed, and where that begins. */
function tablesOf(file) {
  let at = 48;
  const number = () => {
    let sum = 0;
    for (let byte = 0x80; byte & 0x80; sum = sum * 128 + (byte & 0x7f))
      byte = file[at++];
    return sum;
  };
  let from = 0;
  const tables = Array.from({ length: file.readUInt16BE(12) }, () => {
    const flags = file[at++];
    const name =
      KNOWN[flags & 63] ?? file.toString('latin1', at, (at += 4)).trim();
    const whole = number();
    const isPacked = flags >> 6 !== (SHAPES.has(name) ? 3 : 0);
    const table = { name, from, length: isPacked ? number() : whole };
    from += table.length;
    return table;
  });
  return { tables, at };
}

/** A copy of a WOFF2 file with some wrong bytes in its tables, apart from the shapes of letters, and which bytes those are. */
export function damage(file, r) {
  const { tables, at } = tablesOf(file);
  const size = file.readUInt32BE(20);
  const all = brotliDecompressSync(file.subarray(at, at + size));
  const open = tables.filter(
    (t) => t.length && !/^(?:glyf|gvar)$/.test(t.name)
  );
  const wrong = Array.from({ length: 1 + r.below(12) }, () => {
    const { name, from, length } = r.of(open);
    // The numbers that lead to everything else are at the start.
    const place = r.below(r.chance(0.5) ? length : Math.min(length, 64));
    const old = all[from + place];
    const now = r.of([0, 1, 0x7f, 0x80, 0xff, old ^ (1 << r.below(8))]);
    all[from + place] = now;
    return `${name}[${place}] = ${now}`;
  });
  const packed = brotliCompressSync(all, {
    params: { [constants.BROTLI_PARAM_QUALITY]: 1 },
  });
  const end = Buffer.alloc(-(at + packed.length) & 3);
  const font = Buffer.concat([file.subarray(0, at), packed, end]);
  font.writeUInt32BE(font.length, 8);
  font.writeUInt32BE(packed.length, 20);
  return { font, wrong };
}

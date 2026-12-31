import { normalizePunctuation, normalizeWord } from './normalization.js';

/** Offsets are half-open UTF-16 indices into the original text. */
export interface Word {
  start: number;
  end: number;
  form: string;
  /** The grader sets this on text such as inline code. */
  opaque?: true;
}

// Leave the final period available for sentence detection except inside
// compounds such as U.S.-based. Degree abbreviations can have longer parts.
const segmentDegree = /(?:ph|ed|psy|pharm)\.d|[bm]\.(?:sc|ed|eng)|[md]\.phil/u;
const segmentDegreeWord = new RegExp('^(?:' + segmentDegree.source + ')$', 'u');

export function isDegreeAbbreviation(form: string): boolean {
  return segmentDegreeWord.test(form);
}

const segmentDotted = /(?:\p{L}\p{M}*\.)+\p{L}\p{M}*/u;
const segmentInitialEnd = /(?![\p{L}\p{M}\p{N}])(?:\.(?=[-']))?/u;
const segmentInitialism =
  '(?:' +
  segmentDotted.source +
  '|' +
  segmentDegree.source +
  ')' +
  segmentInitialEnd.source;

// Decimal groups, times, versions, fractions and scientific notation.
// Unicode numbers also include superscripts, Roman numerals and glyphs like ½.
const segmentNumber =
  /(?:v?\p{Nd}+(?:[,\u00a0\u2009\u202f]\p{Nd}{3}(?!\p{Nd})|[.:/]\p{Nd}+)+|(?<![\p{L}\p{Nd}.])\.\p{Nd}+|\p{Nd}+(?=e[+−-]\p{Nd}|[⁺⁻])|\p{N}+⁄\p{N}+)(?:e[+−-]?\p{Nd}+|[⁺⁻][⁰¹²³⁴⁵⁶⁷⁸⁹]+)?[\p{L}\p{M}\p{N}]*/u;
const segmentPlain = /[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/u;
const segmentStem = `(?:${segmentInitialism}|${segmentNumber.source}|${segmentPlain.source})`;

// A hyphen can sit next to an elision mark on either side. Keep layout
// hints inside the span, but remove them from the form used by the grader.
const segmentJoin = /(?:'?\u2060?-\u2060?'?|['\u00ad\u2060])/u;
function segmentCompound(stem: string): string {
  return `${stem}(?:${segmentJoin.source}${stem})*`;
}

// Bound speculative scans for email users and bare hostnames on dotted lists.
const segmentMailbox =
  /[\p{L}\p{Nd}][\p{L}\p{M}\p{Nd}._%+&!='-]{0,63}@(?:[\p{L}\p{M}\p{Nd}-]+\.)+(?:\p{L}\p{M}*){2,}/u;
const segmentDomain =
  /(?:[\p{L}\p{Nd}][\p{L}\p{M}\p{Nd}-]{0,62}\.){1,5}(?:com|org|net|edu|gov|mil|int|io|co|uk|us|ca|au|ai|dev|app|info|biz|me)\b(?::\d{1,5})?/u;
const segmentUrlChar = /(?:[^\s<>"'“”—]|'(?=[\p{L}\p{N}]))/u;
const segmentWeb = `(?:(?:https?://|ftp://|www\\.)${segmentUrlChar.source}+|${segmentDomain.source}(?:[/?#]${segmentUrlChar.source}*|'s\\b)?)`;
const segmentToken = new RegExp(
  `${segmentMailbox.source}|(${segmentWeb})|${segmentCompound(segmentStem)}`,
  'giu'
);

// Avoid probing for mailboxes and domains at every word of ordinary prose.
const segmentSpecial =
  /\.\S|:\/\/|⁄|[,:/\u00a0\u2009\u202f]\p{Nd}|[⁺⁻]|[eE][+−]\p{Nd}/u;
const segmentPlainToken = new RegExp(
  segmentCompound(segmentPlain.source),
  'gu'
);

function segmentWebEnd(value: string): number {
  let end = value.length;
  // A parenthesized URL may itself contain parentheses, as in a wiki link.
  let excess =
    (value.match(/\)/gu)?.length ?? 0) - (value.match(/\(/gu)?.length ?? 0);
  while (end > 0) {
    const last = value.charAt(end - 1);
    if (last === ')' && excess > 0) excess--;
    else if (!/[.,;:!?…»”\]}。！？]/u.test(last)) break;
    end--;
  }
  return end;
}

/** Locate words in one line, optionally offset into the full document. */
export function segmentWords(line: string, offset = 0): Word[] {
  // These substitutions preserve UTF-16 length. Case conversion and NFC may
  // change it, so apply those only after locating each span.
  const ascii = !/[^\p{ASCII}]/u.test(line);
  const source = ascii
    ? line
    : normalizePunctuation(line)
        // A superscript immediately after a stop is a note marker. Keep
        // superscript digits in powers and typeset fractions elsewhere.
        .replace(/\d\ufe0f?\u20e3|(?<=[.!?])[⁰¹²³⁴⁵⁶⁷⁸⁹]+(?=\s|$)/gu, (mark) =>
          ' '.repeat(mark.length)
        );
  const pattern = segmentSpecial.test(source)
    ? segmentToken
    : segmentPlainToken;
  const words: Word[] = [];
  // Keep the global expression's cursor local to this line.
  const scan = new RegExp(pattern);
  let match;
  while ((match = scan.exec(source))) {
    const raw = match[0];
    const token = match[1] ? raw.slice(0, segmentWebEnd(raw)) : raw;
    const start = offset + match.index;
    const form = ascii ? token.toLowerCase() : normalizeWord(token);
    // A stylized name can substitute ! for a letter after its capital initial.
    // Allow mixed case or an all-caps spelling, never a following sentence in title case.
    if (
      match.index > 1 &&
      source[match.index - 1] === '!' &&
      /^(?:\p{Ll}|\p{Lu}{2,}$)/u.test(token)
    ) {
      const last = words.at(-1);
      if (
        last &&
        last.end === start - 1 &&
        /^\p{Lu}\p{M}*$/u.test(line.slice(last.start - offset, match.index - 1))
      ) {
        last.end = start + token.length;
        last.form += '!' + form;
        continue;
      }
    }
    words.push({ start, end: start + token.length, form });
  }
  return words;
}

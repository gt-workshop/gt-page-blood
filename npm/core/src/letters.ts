// Count code points without allocating a match for every letter. Check
// ASCII A-Z and a-z directly and use Unicode letter categories elsewhere.
export function countLetters(text: string): number {
  let letters = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.codePointAt(i)!;
    if (code < 128) {
      if ((code >= 65 && code <= 90) || (code >= 97 && code <= 122)) letters++;
    } else {
      if (/\p{L}/u.test(String.fromCodePoint(code))) letters++;
      if (code > 0xffff) i++;
    }
  }
  return letters;
}

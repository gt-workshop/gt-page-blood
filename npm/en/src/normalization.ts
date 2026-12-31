/** Fold punctuation before locating words without moving UTF-16 offsets. */
export function normalizePunctuation(text: string): string {
  return text.replace(/[‘’ʼ＇]/gu, "'").replace(/[‐‑]/gu, '-');
}

/** Matching form for an English token, including tokens from other splitters. */
export function normalizeWord(token: string): string {
  const lower = token.toLowerCase();
  if (!/[^\p{ASCII}]/u.test(lower)) return lower;
  return normalizePunctuation(lower)
    .replace(/[\u00ad\u2060]/gu, '')
    .normalize('NFC');
}

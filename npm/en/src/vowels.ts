/** Extra effort from English vowel runs in a normalized word form. */
export function vowelEffort(form: string): number {
  const base = /[^\p{ASCII}]/u.test(form)
    ? form.normalize('NFD').replace(/\p{M}/gu, '')
    : form;
  if (base.length < 3) return 0;
  let runs = 0;
  let previousVowel = false;
  for (let i = 0; i < base.length; i++) {
    const vowel = 'aeiouy'.includes(base.charAt(i));
    if (vowel && !previousVowel) runs++;
    previousVowel = vowel;
  }
  if (runs < 2) return 0;
  const silent = /(?:[^aeiouyl]e|[^aeioutyd]ed)$/.test(base);
  const extraRuns = runs - 1 - Number(silent);
  return 0.52 * Math.min(4, extraRuns);
}

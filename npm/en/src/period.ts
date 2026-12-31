import { isDegreeAbbreviation, type Word } from './words.js';

export const segmentPrefixes = new Set(
  'mr mrs ms mx dr prof rev hon pres gov sen rep gen lt col capt sgt maj cmdr fr mt messrs mme mlle e.g i.e vs cf'.split(
    ' '
  )
);
const segmentReferences = new Set(
  'no nos fig figs eq eqs vol vols pp ch sec art ext jan feb mar apr jun jul aug sep sept oct nov dec'.split(
    ' '
  )
);
const segmentAbbreviations = new Set(
  'etc jr sr inc corp co ltd dept univ ave rd blvd apt approx est misc esp min max oz lb lbs ft hr hrs sec yrs incl excl mon tue tues wed thu thur thurs fri sat sun'.split(
    ' '
  )
);
export const segmentStarters = new Set(
  'a an the i you he she it we they my your his her its our their this that these those there here then now next later today tomorrow yesterday but and so however meanwhile when where who why what how can do is was are if another please did does has have'.split(
    ' '
  )
);
const segmentLocation =
  /^(?:in|at|by|from|to|near|on|onto|off|along|down|past|across|around|through|throughout|outside|inside|towards?)$/u;
export const segmentCapital = /^(?:[\p{Lu}\p{Lt}]|\p{Ll}\p{Lu})/u;
const segmentWeekday = /^(?:mon|tues|wednes|thurs|fri|satur|sun)day$/u;
const segmentPredicate =
  /^(?:\p{Ll}{2,}ed|is|was|were|will|can|would|could|should|might|has|had|did|went|came|left|said|began|became|felt|took|chose|saw|bought|got|made|won|wrote|looks|seems|starts|ends|comes|goes|says|sells)$/u;

export function segmentHasPredicate(
  word: Word | undefined,
  line: string,
  offset: number
): boolean {
  return (
    !!word &&
    segmentPredicate.test(line.slice(word.start - offset, word.end - offset))
  );
}

function segmentTimeBreak(
  words: Word[],
  i: number,
  first: number,
  line: string,
  offset: number
): boolean {
  const current = words[i]!;
  const next = current.form;
  if (
    /^(?:[acehmp][sd]t|[cemp]t|a[cew][sd]t|nz[sd]t|bst|ist|cest|cet|utc|gmt)$/u.test(
      next
    )
  )
    return false;
  // In an opening time phrase the subject of the main clause is still ahead.
  if (
    i - first === 3 &&
    /^(?:at|by|until|since|after|before|around|from|about|the|a|an)$/u.test(
      words[first]!.form
    )
  )
    return false;
  if (
    segmentLocation.test(next) &&
    /^\p{Lu}{2,}$/u.test(
      line.slice(current.start - offset, current.end - offset)
    )
  )
    return false;
  // A day can finish a timestamp or start an independent clause.
  if (segmentWeekday.test(next)) {
    const part = /^(?:morning|afternoon|evening|night)$/u.test(
      words[i + 1]?.form ?? ''
    );
    return segmentHasPredicate(words[i + (part ? 2 : 1)], line, offset);
  }
  // Keep a following zone or placename ending in "time" with the clock.
  if (segmentStarters.has(next)) return true;
  const zone = line.slice(current.start - offset, current.start - offset + 64);
  return !/^(?:\p{Lu}[\p{L}\p{M}]*\s+){1,3}(?:(?:standard|daylight)\s+)?[Tt]ime\b/u.test(
    zone
  );
}

export function segmentPeriodBreak(
  words: Word[],
  i: number,
  first: number,
  capitalized: boolean,
  line: string,
  offset: number
): boolean {
  // segmentLine only considers gaps between two known words.
  const prior = words[i - 1]!;
  const previous = prior.form;
  const current = words[i]!;
  const next = current.form;
  const before = i - 2 >= first ? words[i - 2] : undefined;
  const earlier = i - 3 >= first ? words[i - 3]!.form : '';
  // A list marker belongs to the same sentence as the item on its line.
  if (
    i - 1 === first &&
    /^(?:\p{Nd}{1,3}|\p{L}\p{M}*|x{0,3}(?:ix|iv|v?i{0,3}))$/u.test(previous)
  )
    return false;
  if (previous === 'al' && before?.form === 'et') return capitalized;
  if (previous === 'st' || previous === 'dr') {
    // A street name after a house number or preposition is evidence for
    // "Street" or "Drive". Otherwise prefer a title before a name.
    if (!capitalized || !before) return false;
    const streetName = line.slice(before.start - offset, before.end - offset);
    return (
      (previous === 'st' && segmentStarters.has(next)) ||
      /^\p{Nd}/u.test(streetName) ||
      (segmentCapital.test(streetName) &&
        (segmentLocation.test(earlier) ||
          /^\p{Nd}/u.test(earlier) ||
          (previous === 'st' &&
            !!earlier &&
            segmentHasPredicate(words[i + 1], line, offset))))
    );
  }
  if (segmentPrefixes.has(previous)) {
    // Lowercase locale codes and units can look like titles (Fr. and Ms.).
    return (
      capitalized &&
      line[prior.start - offset] === previous[0] &&
      (previous === 'fr' ||
        (previous === 'ms' && /^\p{Nd}/u.test(before?.form ?? '')))
    );
  }
  if (segmentReferences.has(previous)) {
    if (
      previous === 'no' &&
      /^(?:vote[ds]?|voting|said|say|says|answered|replied)$/u.test(
        before?.form ?? ''
      )
    )
      return true;
    if (/^\p{N}/u.test(next)) return false;
    // A standalone negative answer can precede a lowercase proper name.
    if (previous === 'no' && !before) return true;
    // Figure and section labels can be letters. The common noun "fig"
    // followed by the start of a sentence is a different reading.
    if (
      capitalized &&
      /^\p{L}$/u.test(next) &&
      /^(?:figs?|eqs?|sec|ch|art)$/u.test(previous) &&
      segmentCapital.test(line.slice(prior.start - offset, prior.end - offset))
    )
      return false;
    return capitalized;
  }
  // Treat "in." as inches after a measurement, not after "written in".
  if (
    /^(?:tsp|tbsp|tbs|pt|qt|gal|fl|in|yd|mi|kg|mg|ml|cm|mm|km)s?$/u.test(
      previous
    ) &&
    /^\p{Nd}/u.test(before?.form ?? '')
  )
    return capitalized;
  if (/^[ap]\.m$/u.test(previous))
    return capitalized && segmentTimeBreak(words, i, first, line, offset);
  if (
    /^[js]r$/u.test(previous) &&
    !segmentHasPredicate(words[i + 1], line, offset) &&
    /^(?:memorial|park|school|library|cent(?:er|re)|museum|avenue|blvd|boulevard|drive|way|street|day|highway)$/u.test(
      next
    )
  )
    return false;
  if (segmentAbbreviations.has(previous) || isDegreeAbbreviation(previous))
    return capitalized;
  if (/^(?:\p{L}\p{M}*\.)*\p{L}\p{M}*$/u.test(previous)) {
    if (!capitalized) return false;
    if (
      /^(?:plan|option|grade|vitamin|type|line|row|part|group|class|route|section|appendix|letter)$/u.test(
        before?.form ?? ''
      )
    )
      return true;
    if (
      line.charAt(current.end - offset) === '.' &&
      /^\p{L}\p{M}*$/u.test(next)
    )
      return false;
    // A lowercase symbol, or a label followed by a new instruction,
    // is less likely to be a person's initial.
    if (
      previous.length === 1 &&
      (/^\p{Ll}$/u.test(line[prior.start - offset]!) ||
        (/^(?:add|list|set|read|use|open|check|select)$/u.test(next) &&
          /^(?:a|an|the|its|your|this|these)$/u.test(words[i + 1]?.form ?? '')))
    )
      return true;
    if (segmentStarters.has(next.split("'", 1)[0]!)) return true;
    if (
      previous.length === 1 &&
      (/^an?$/u.test(before?.form ?? '') ||
        (/^(?:and|or)$/u.test(before?.form ?? '') && earlier.length === 1)) &&
      segmentHasPredicate(words[i + 1], line, offset)
    )
      return true;
    // Prefer to keep a name together. A dotted location followed by a
    // capitalized subject and a likely finite verb suggests a new clause.
    const location = before?.form === 'the' ? earlier : before?.form;
    return (
      previous.includes('.') &&
      (segmentLocation.test(location ?? '') ||
        (before && line[before.end - offset] === ',') ||
        /^(?:(?:visit|tour|reach|cross)(?:s|ed|ing)?|explored?|entered|left|leave)$/u.test(
          location ?? ''
        )) &&
      segmentHasPredicate(words[i + 1], line, offset)
    );
  }
  return true;
}

import { validateDifficulty } from './difficulty.js';
import { errorMessage } from './errors.js';
import { validRange } from './range.js';
import type {
  CoreOptions,
  GradedSentence,
  GradedWord,
  IncrementalContext,
  Language,
  Segmenter,
} from './contract.js';

function canonicalLocale(locale: string): string {
  if (typeof locale !== 'string')
    throw new RangeError(errorMessage('invalidLocale'));
  try {
    return Intl.getCanonicalLocales(locale)[0]!;
  } catch (cause) {
    throw new RangeError(errorMessage('invalidLocale'), { cause });
  }
}

export function incrementalContext(
  segmenter?: Segmenter | 'intl'
): IncrementalContext | undefined {
  if (segmenter === undefined || segmenter === 'intl') return 'line';
  return segmenter.incremental === undefined
    ? undefined
    : validateContext(segmenter.incremental);
}

function validateContext(context: IncrementalContext): IncrementalContext {
  if (context === 'line') return context;
  if (
    !context ||
    !Number.isSafeInteger(context.words) ||
    context.words < 0 ||
    !Number.isSafeInteger(context.codeUnits) ||
    context.codeUnits < 0
  )
    throw new RangeError(errorMessage('invalidContext'));
  return Object.freeze({ words: context.words, codeUnits: context.codeUnits });
}

/** Opt a splitter into fragment processing without modifying the original function. */
export function defineSegmenter(
  split: Segmenter,
  context: IncrementalContext = 'line'
): Segmenter {
  if (typeof split !== 'function')
    throw new TypeError(errorMessage('invalidSegmenter'));
  const wrapper: Segmenter = (text, locale) => split(text, locale);
  return Object.freeze(
    Object.assign(wrapper, {
      incremental: validateContext(context),
    })
  );
}

function validateLanguage(language: Language): string {
  if (!language || typeof language !== 'object')
    throw new TypeError(errorMessage('invalidLanguage'));
  const { rules, segmenter, normalizeWord, scoring, blockLocal, difficulty } =
    language;
  if (
    blockLocal !== undefined &&
    (!Array.isArray(blockLocal) ||
      blockLocal.some((fn) => typeof fn !== 'function'))
  )
    throw new TypeError(errorMessage('invalidLocal'));
  for (const [name, value] of Object.entries({ rules, scoring, difficulty })) {
    if (
      value !== undefined &&
      (!value || typeof value !== 'object' || Array.isArray(value))
    )
      throw new TypeError(errorMessage('invalidSettings', name));
  }
  for (const [name, fn] of Object.entries({
    segmenter,
    normalizeWord,
    compileRules: language.compileRules,
    ruleNamespace: language.ruleNamespace,
    'scoring.sentence': scoring?.sentence,
    'scoring.document': scoring?.document,
  })) {
    if (fn !== undefined && typeof fn !== 'function')
      throw new TypeError(errorMessage('invalidCallback', name));
  }
  if (difficulty) validateDifficulty(difficulty);
  incrementalContext(segmenter);
  for (const [name, rule] of Object.entries(rules ?? {})) {
    if (!name.trim() || name.includes('.'))
      throw new TypeError(errorMessage('invalidRuleName'));
    if (typeof rule !== 'function')
      throw new TypeError(errorMessage('invalidRuleFunction', name));
  }
  return canonicalLocale(language.locale);
}

/** Validate and freeze a configuration without registering it globally. */
export function defineLanguage<const L extends Language>(
  language: L
): Readonly<L> {
  validateLanguage(language);
  return Object.freeze({
    ...language,
    blockLocal: language.blockLocal && Object.freeze([...language.blockLocal]),
    rules: language.rules && Object.freeze({ ...language.rules }),
    scoring: language.scoring && Object.freeze({ ...language.scoring }),
    difficulty:
      language.difficulty && Object.freeze({ ...language.difficulty }),
  });
}

/** Match complete canonical tags. Aliases can only name a registered target.
 * A package's own aliases apply last, to tags the caller left unmapped. */
export function selectLanguage<Kind extends string>(
  languages: readonly Language<Kind>[] = [],
  {
    locale: requested,
    localeAliases,
  }: Pick<CoreOptions, 'locale' | 'localeAliases'>,
  bundledAliases: ReadonlyMap<string, string> = new Map()
) {
  if (!Array.isArray(languages))
    throw new TypeError(errorMessage('invalidLanguages'));
  const registered = new Map<string, Language<Kind>>();
  for (const language of languages) {
    const tag = validateLanguage(language);
    if (registered.has(tag))
      throw new RangeError(errorMessage('duplicateLocale', tag));
    registered.set(tag, language);
  }
  const first = registered.keys().next().value ?? 'und';
  const tag = requested === undefined ? first : canonicalLocale(requested);
  let locale = tag;
  if (localeAliases !== undefined) {
    if (
      !localeAliases ||
      typeof localeAliases !== 'object' ||
      Array.isArray(localeAliases)
    )
      throw new TypeError(errorMessage('invalidAliases'));
    const seen = new Set<string>();
    for (const [source, target] of Object.entries(localeAliases)) {
      const alias = canonicalLocale(source);
      if (registered.has(alias) || seen.has(alias))
        throw new RangeError(errorMessage('duplicateLocale', alias));
      seen.add(alias);
      const resolved = canonicalLocale(target);
      if (!registered.has(resolved))
        throw new RangeError(errorMessage('unconfiguredLocale', resolved));
      if (tag === alias) locale = resolved;
    }
  }
  if (!registered.has(locale)) locale = bundledAliases.get(locale) ?? locale;
  const language = registered.get(locale);
  const resolution = Object.freeze({
    requested: requested ?? null,
    locale,
    language: language ? locale : null,
  });
  return { resolution, language };
}

export function localeSegmenter(
  locale: string,
  strategy?: 'intl' | Segmenter,
  normalizeWord?: Language['normalizeWord']
): (text: string) => GradedSentence[] {
  const normalize = normalizeWord
    ? (token: string) => normalizeWord(token, locale)
    : (token: string) => token.toLocaleLowerCase(locale).normalize('NFC');
  if (strategy === undefined || strategy === 'intl')
    return intlSegmenter(locale, normalize);
  if (typeof strategy === 'function')
    return (text) => customSegments(text, locale, strategy, normalize);
  throw new TypeError(errorMessage('invalidSegmenter'));
}

function wordForm(form: string): string {
  if (typeof form !== 'string' || !form.trim())
    throw new TypeError(errorMessage('invalidForm'));
  return form;
}

function requireSpans<T>(
  value: Iterable<T>,
  kind: 'sentence' | 'word'
): Iterable<T> {
  if (!value || typeof value !== 'object' || !(Symbol.iterator in value))
    throw new TypeError(errorMessage('invalidSpans', kind));
  return value;
}

function customSegments(
  text: string,
  locale: string,
  split: Segmenter,
  normalize: (token: string) => string
): GradedSentence[] {
  const sentences: GradedSentence[] = [];
  let previousEnd = 0;
  for (const { start, end, words: tokens } of requireSpans(
    split(text, locale),
    'sentence'
  )) {
    if (!validRange(text, start, end, previousEnd))
      throw new RangeError(errorMessage('invalidSentence'));
    previousEnd = end;

    const words: GradedWord[] = [];
    let cursor = start;
    for (const { start: from, end: to, form } of requireSpans(tokens, 'word')) {
      if (!validRange(text, from, to, cursor, end))
        throw new RangeError(errorMessage('invalidWord'));
      const value = form === undefined ? normalize(text.slice(from, to)) : form;
      words.push({ start: from, end: to, form: wordForm(value) });
      cursor = to;
    }
    if (words.length) sentences.push({ start, end, words });
  }
  return sentences;
}

function intlSegmenter(
  locale: string,
  normalize: (token: string) => string
): (text: string) => GradedSentence[] {
  const sentenceBreaks = new Intl.Segmenter(locale, {
    localeMatcher: 'lookup',
    granularity: 'sentence',
  });
  const wordBreaks = new Intl.Segmenter(locale, {
    localeMatcher: 'lookup',
    granularity: 'word',
  });

  return (text) => {
    const sentences: GradedSentence[] = [];
    for (const line of text.matchAll(/[^\r\n\v\f\u0085\u2028\u2029]+/gu)) {
      for (const part of sentenceBreaks.segment(line[0])) {
        const offset = line.index + part.index;
        // ICU treats digit keycaps as numbers. Preserve their UTF-16 widths.
        const source = part.segment.replace(/\d\ufe0f?\u20e3/gu, (keycap) =>
          ' '.repeat(keycap.length)
        );
        const words: GradedWord[] = [];
        for (const token of wordBreaks.segment(source)) {
          if (!token.isWordLike) continue;
          const start = offset + token.index;
          words.push({
            start,
            end: start + token.segment.length,
            form: wordForm(normalize(token.segment)),
          });
        }
        if (words.length) {
          sentences.push({
            start: offset + part.segment.search(/\S/u),
            end: offset + part.segment.trimEnd().length,
            words,
          });
        }
      }
    }
    return sentences;
  };
}

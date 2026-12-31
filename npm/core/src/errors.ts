type ErrorMessage = {
  whatHappened: string;
  why?: string;
  reassurance?: string;
} & ({ fix: string; wayOut?: string } | { fix?: string; wayOut: string });

type ErrorCatalog = Readonly<Record<string, ErrorMessage>>;

const errors = {
  invalidLocale: {
    whatHappened: 'The locale is not a valid language tag.',
    fix: 'Use a BCP 47 tag such as “fr-CA”.',
  },
  unconfiguredLocale: {
    whatHappened: 'No language configuration matches “{name}”.',
    fix: 'Choose a configured locale or map the tag to one with localeAliases.',
  },
  invalidAliases: {
    whatHappened: 'The localeAliases option is invalid.',
    fix: 'Pass an object mapping language tags to configured locales.',
  },
  duplicateLocale: {
    whatHappened: 'Duplicate language locale “{name}”.',
    why: 'Multiple entries resolve to the same language tag.',
    fix: 'Register each canonical locale only once.',
  },
  invalidLanguages: {
    whatHappened: 'The languages option is not an array.',
    fix: 'Pass an array of language configurations.',
  },
  invalidLanguage: {
    whatHappened: 'A language configuration is missing or malformed.',
    fix: 'Supply an object with a locale for each language.',
  },
  invalidSettings: {
    whatHappened:
      'The language’s {name} setting is not a configuration object.',
    fix: 'Pass an object that maps names to functions.',
    wayOut: 'Omit this setting to use the defaults.',
  },
  invalidCallback: {
    whatHappened: 'The language’s {name} callback is not a function.',
    fix: 'Pass a function or omit the callback.',
  },
  invalidRuleName: {
    whatHappened: 'A language rule has an invalid name.',
    fix: 'Give each rule a nonblank key without dots in rules.',
  },
  reservedRule: {
    whatHappened: '“{name}” is a reserved issue type.',
    why: 'The grader already uses this type for sentence difficulty.',
    fix: 'Choose a different rule name or namespace.',
  },
  invalidRuleFunction: {
    whatHappened: 'The language rule “{name}” is not a function.',
    fix: 'Supply a function that returns an iterable of ranges.',
  },
  unselectedRule: {
    whatHappened:
      'A compiled rule reported an issue for a check that was not selected.',
    fix: 'Return only issue types from the map passed to compileRules.',
  },
  invalidScore: {
    whatHappened: 'The score is outside the grading scale.',
    fix: 'Return a finite score from 1 to 18.',
  },
  invalidThresholds: {
    whatHappened: 'The sentence difficulty thresholds are invalid.',
    fix: 'Set both grades to integers with 1 <= hard < veryHard <= 18.',
  },
  invalidMinWords: {
    whatHappened: 'The minimum sentence length is invalid.',
    fix: 'Set minWords to a positive integer.',
  },
  invalidScoring: {
    whatHappened: 'The grader’s scoring configuration is invalid.',
    fix: 'Pass an object with a sentence function, a document function or both.',
  },
  missingScoring: {
    whatHappened: 'No sentence scoring is configured for “{name}”.',
    why: 'Reading grades depend on the language.',
    fix: 'Choose a configured locale, map the tag to one with localeAliases or supply scoring.sentence.',
  },
  invalidPlugins: {
    whatHappened: 'The plugins option is not an array.',
    fix: 'Pass a list of plugins or omit plugins to use the default checks.',
  },
  invalidPlugin: {
    whatHappened: 'A plugin configuration is invalid.',
    fix: 'Use a unique name without dots, a sync or async mode, a scope and a run function. The name “scoring” is reserved.',
  },
  invalidNamespace: {
    whatHappened: 'The issue namespace for “{name}” is invalid.',
    fix: 'Use a nonblank namespace without dots.',
  },
  invalidListener: {
    whatHappened: 'The session listener or its error handler is invalid.',
    fix: 'Pass a function to subscribe and use a function for onListenerError when provided.',
  },
  invalidData: {
    whatHappened: 'The plugin “{name}” returned invalid issue data.',
    fix: 'Supply a JSON object containing only finite numbers, strings, booleans, arrays, objects and null.',
  },
  asyncGrade: {
    whatHappened: 'This grader has asynchronous plugins.',
    fix: 'Use gradeAsync(text) or createSession().',
  },
  failedPlugin: {
    whatHappened: 'The plugin “{name}” failed.',
    fix: 'Check the failure details in the error’s cause and try again.',
  },
  unknownFailure: {
    whatHappened: 'The callback failed without a readable message.',
    fix: 'Throw an Error with a message that describes the failure.',
  },
  invalidScheduling: {
    whatHappened: 'A scheduling or cache limit is invalid.',
    fix: 'Use positive integer concurrency and batch size, and nonnegative integers for debounce and historyBytes.',
  },
  invalidBatch: {
    whatHappened: 'The plugin “{name}” returned a batch of the wrong length.',
    fix: 'Return one list of issues for each input text in order.',
  },
  invalidPassage: {
    whatHappened: 'The passage lengths are invalid.',
    fix: 'Use positive integers with minWords no greater than targetWords.',
  },
  invalidDependency: {
    whatHappened: 'The document scorer has an invalid plugin dependency.',
    fix: 'List the names of registered asynchronous plugins in dependsOn.',
  },
  invalidEdit: {
    whatHappened: 'The edit falls outside the text or splits a surrogate pair.',
    fix: 'Supply ordered UTF-16 offsets and a replacement string.',
  },
  disposed: {
    whatHappened: 'The grading session has been disposed.',
    fix: 'Create a new session to continue grading.',
  },
  invalidPluginResult: {
    whatHappened: 'The plugin “{name}” returned an unsupported result.',
    fix: 'Return an array or another synchronous iterable of issues.',
  },
  invalidContext: {
    whatHappened: 'The segmenter’s incremental context is invalid.',
    fix: 'Use “line” or provide nonnegative safe integers for words and codeUnits.',
  },
  invalidLocal: {
    whatHappened: 'The language’s blockLocal setting is invalid.',
    fix: 'List only callbacks that accept a fragment with relative offsets.',
  },
  invalidSegmenter: {
    whatHappened: 'The segmenter option is unsupported.',
    fix: 'Set segmenter to “intl” or supply a synchronous function.',
  },
  invalidSpans: {
    whatHappened: 'The segmenter did not provide iterable {name} spans.',
    fix: 'Supply an array or another synchronous iterable of spans.',
  },
  invalidSentence: {
    whatHappened: 'A sentence range is invalid or out of order.',
    fix: 'Use nonempty, nonoverlapping UTF-16 ranges in document order without splitting surrogate pairs.',
  },
  invalidWord: {
    whatHappened: 'A word range is invalid or out of order.',
    fix: 'Use nonempty, ordered UTF-16 ranges inside the sentence without overlaps or split surrogate pairs.',
  },
  invalidGradeOptions: {
    whatHappened: 'The grading options are not an object.',
    fix: 'Pass an object with an opaque array, or omit the options.',
  },
  invalidOpaque: {
    whatHappened: 'The opaque ranges are invalid or out of order.',
    fix: 'Pass an array of nonempty, nonoverlapping UTF-16 ranges in document order without splitting surrogate pairs.',
  },
  invalidForm: {
    whatHappened: 'The normalized word form is invalid.',
    fix: 'Use a nonblank string for the normalized word.',
  },
  invalidIssueType: {
    whatHappened: 'An issue has no usable type.',
    fix: 'Set type to a nonblank string without dots.',
  },
  invalidRange: {
    whatHappened: 'Invalid UTF-16 range for “{name}”.',
    fix: 'Use a nonempty range inside the document with integer offsets that do not split surrogate pairs.',
  },
  invalidRuleRange: {
    whatHappened: 'Invalid UTF-16 range for rule “{name}”.',
    fix: 'Use absolute document offsets for a nonempty range inside the sentence without splitting surrogate pairs.',
  },
} as const satisfies ErrorCatalog;

// A plugin can reject with any value, including an object without toString.
export function failureMessage(cause: unknown): string {
  try {
    return String(cause instanceof Error ? cause.message : cause);
  } catch {
    return errorMessage('unknownFailure');
  }
}

export function errorMessage<K extends keyof typeof errors>(
  key: K,
  ...[
    name,
  ]: (typeof errors)[K]['whatHappened'] extends `${string}{name}${string}`
    ? [name: string]
    : []
) {
  const { whatHappened, why, reassurance, fix, wayOut }: ErrorMessage =
    errors[key];
  const message = [whatHappened, why, reassurance, fix, wayOut]
    .filter(Boolean)
    .join(' ');
  // A callback keeps names containing dollar signs and braces literal.
  return name === undefined ? message : message.replace('{name}', () => name);
}

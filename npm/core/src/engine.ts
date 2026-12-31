import {
  editBlocks,
  editPassageBlocks,
  type BlockEditor,
  type SplitSentences,
} from './blocks.js';
import { passageCuts, passageSize, type PassageSize } from './passage.js';
import { errorMessage } from './errors.js';
import { countLetters } from './letters.js';
import {
  outsideOpaque,
  readOptions,
  segmentOpaque,
  type SourceText,
} from './opaque.js';
import { createGradingSession } from './session.js';
import {
  preparePlugins,
  runPlugins,
  type RegisteredUnitPlugin,
} from './issues.js';
import {
  incrementalContext,
  localeSegmenter,
  selectLanguage,
} from './locale.js';
import type {
  Analysis,
  Language,
  LocaleResolution,
  CoreIssue,
  CoreOptions,
  CoreResult,
  CanGrade,
  DefaultKinds,
  GradeOptions,
  QualifiedType,
  ResultIssue,
  PluginList,
  GradedSentence,
  GraderScoring,
  GradingSession,
  SessionOptions,
} from './contract.js';

function checkScore(score: number): number {
  if (!Number.isFinite(score) || score < 1 || score > 18)
    throw new RangeError(errorMessage('invalidScore'));
  return score;
}

// Opaque scopes must see the full document. The built-in passage scope
// can restart at a confirmed boundary with no preceding state.
function blockEditor(
  plugins: readonly RegisteredUnitPlugin[],
  splitter: SplitSentences
): BlockEditor | undefined {
  const sizes = new Map<string, PassageSize>();
  let allowSpaces = true;
  for (const { plugin } of plugins) {
    const { scope } = plugin;
    if (plugin.cache === false || scope === 'document') return;
    if (scope === 'paragraph') allowSpaces = false;
    if (typeof scope !== 'function') continue;
    const size = passageSize(scope);
    if (!size) return;
    sizes.set(size.minWords + '/' + size.targetWords, size);
  }
  if (!sizes.size)
    return (...args) => editBlocks(...args, allowSpaces ? splitter : undefined);
  const cuts = passageCuts(Array.from(sizes.values()));
  return (...args) => editPassageBlocks(...args, splitter, cuts, allowSpaces);
}

// Callbacks accepting offsets and full text may depend on distant edits.
// Replacing an approved callback invalidates its opt-in.
function localCallbacks(language: Language | undefined, useRules: boolean) {
  if (!language) return true;
  const { rules, blockLocal, compileRules, scoring } = language;
  if (scoring?.sentence && !blockLocal?.includes(scoring.sentence))
    return false;
  if (!useRules || !rules) return true;
  if (compileRules && !blockLocal?.includes(compileRules)) return false;
  return Object.values(rules).every(
    (rule) => rule && blockLocal?.includes(rule)
  );
}

/** Reusable grader. Only explicit sessions retain document state. */
export abstract class BaseGrader<
  Kind extends string,
  P extends PluginList,
  Default extends QualifiedType = DefaultKinds<Kind>,
> {
  readonly #resolution: LocaleResolution;
  readonly #segment;
  readonly #scoreSentence: (text: string, sentence: GradedSentence) => number;
  readonly #scoreDocument: GraderScoring<ResultIssue<Default, P>>['document'];
  readonly #plugins;
  readonly #edit: BlockEditor | undefined;
  readonly #dependencies: ReadonlySet<string>;
  readonly #async: boolean;
  readonly #exposesAnalysis: boolean;

  protected constructor(
    options: CoreOptions<Kind, P, Default>,
    // Only a package's own fixed language can supply engine-owned spans.
    bundled?: Language<Kind> & { segmenter(text: string): GradedSentence[] },
    bundledAliases?: ReadonlyMap<string, string>
  ) {
    const { segmenter, plugins, scoring = {} } = options;
    const { resolution, language } = selectLanguage(
      bundled ? [bundled] : options.languages,
      options,
      bundledAliases
    );
    const { locale } = resolution;
    const bundledSegmenter =
      bundled && language === bundled ? bundled.segmenter : undefined;
    if (
      !scoring ||
      typeof scoring !== 'object' ||
      Array.isArray(scoring) ||
      (scoring.sentence !== undefined &&
        typeof scoring.sentence !== 'function') ||
      (scoring.document !== undefined && typeof scoring.document !== 'function')
    )
      throw new TypeError(errorMessage('invalidScoring'));

    this.#resolution = resolution;
    // The bundled splitter already owns fresh, normalized spans. Validate
    // and copy spans from every caller-supplied splitter as usual.
    this.#segment =
      bundledSegmenter && segmenter === undefined
        ? bundledSegmenter
        : localeSegmenter(
            locale,
            segmenter === undefined ? language?.segmenter : segmenter,
            language?.normalizeWord
          );
    const sentence = scoring.sentence ?? language?.scoring?.sentence;
    if (!sentence) throw new RangeError(errorMessage('missingScoring', locale));
    // Only a package's own fixed scorer can receive mutable spans.
    const bundledScorer = sentence === bundled?.scoring?.sentence;
    this.#scoreSentence = bundledScorer
      ? (text, span) => sentence(span, text)
      : (text, span) => sentence(Object.freeze(span), text);
    this.#scoreDocument = scoring.document ?? language?.scoring?.document;
    this.#plugins = preparePlugins(language, plugins);
    const { scoped } = this.#plugins;
    const asyncNames = scoped
      .filter(({ plugin }) => plugin.mode === 'async')
      .map(({ plugin }) => plugin.name);
    this.#async = asyncNames.length > 0;
    const dependencies =
      scoring.dependsOn ??
      (scoring.document ? undefined : language?.scoring?.dependsOn) ??
      asyncNames;
    if (
      !Array.isArray(dependencies) ||
      dependencies.some((name) => !asyncNames.includes(name))
    )
      throw new TypeError(errorMessage('invalidDependency'));
    this.#dependencies = new Set(dependencies);
    const context = incrementalContext(segmenter ?? language?.segmenter);
    if (
      context &&
      !scoring.sentence &&
      !this.#scoreDocument &&
      localCallbacks(language, plugins === undefined)
    ) {
      this.#edit = blockEditor(scoped, {
        split: (source) => this.#split(source),
        context,
      });
    }
    // Only internal rules can see the default analysis. Core languages,
    // plugins and scoring hooks must always receive immutable inputs.
    this.#exposesAnalysis =
      !bundledSegmenter ||
      scoped.length > 0 ||
      !bundledScorer ||
      !!this.#scoreDocument;
  }

  #split({ text, opaque }: SourceText) {
    return opaque.length
      ? segmentOpaque(text, opaque, this.#segment)
      : this.#segment(text);
  }

  #analyze(source: SourceText, spans = this.#split(source)) {
    const { text } = source;
    const protect = this.#exposesAnalysis;
    let total = 0;
    let wordCount = 0;
    const sentences = spans.map((sentence) => {
      const { start, end, words } = sentence;
      if (protect) {
        for (const word of words) Object.freeze(word);
        Object.freeze(words);
      }
      const score = checkScore(this.#scoreSentence(text, sentence));
      total += score * words.length;
      wordCount += words.length;
      const scored = { start, end, words, score };
      return protect ? Object.freeze(scored) : scored;
    });

    // Normalize only for counting. Every span addresses the original text.
    const counts = {
      letters: countLetters(text.normalize('NFC')),
      words: wordCount,
      sentences: sentences.length,
    };
    const analysis = {
      text,
      locale: this.#resolution.locale,
      counts,
      sentences,
    };
    if (protect) {
      Object.freeze(counts);
      Object.freeze(sentences);
      Object.freeze(analysis);
    }
    return { analysis, total };
  }

  #document(analysis: Analysis, issues: CoreIssue[]) {
    const context = Object.freeze({
      ...analysis,
      issues: Object.freeze(
        (issues as ResultIssue<Default, P>[]).map((issue) =>
          Object.freeze({ ...issue, range: Object.freeze({ ...issue.range }) })
        )
      ),
    });
    return Math.round(checkScore(this.#scoreDocument!(context)));
  }

  /** Inspect language selection without grading a document. */
  get localeResolution(): LocaleResolution {
    return this.#resolution;
  }

  createSession(
    options?: SessionOptions
  ): GradingSession<ResultIssue<Default, P>> {
    return this.#session(options);
  }

  #session(options?: SessionOptions, throwScoringErrors = false) {
    return createGradingSession(
      {
        ...this.#plugins,
        throwScoringErrors,
        analyze: (source, spans) => this.#analyze(source, spans),
        edit: this.#edit,
        dependencies: this.#dependencies,
        document: this.#scoreDocument
          ? (analysis, issues) => this.#document(analysis, issues)
          : undefined,
      },
      options
    ) as GradingSession<ResultIssue<Default, P>>;
  }

  async gradeAsync(
    text: string,
    options?: GradeOptions
  ): Promise<CoreResult<ResultIssue<Default, P>>> {
    if (!this.#async) return this.#grade(text, options);
    const session = this.createSession({ historyBytes: 0 });
    try {
      session.update(text, options);
      const { result, errors } = await session.flush();
      const first = errors[0];
      if (first)
        throw new Error(errorMessage('failedPlugin', first.plugin), {
          cause: errors,
        });
      return { ...result, score: result.score! };
    } finally {
      session.dispose();
    }
  }

  /** A grader with any asynchronous plugin must use gradeAsync or a session. */
  readonly grade = this.#grade as CanGrade<P> extends true
    ? (
        text: string,
        options?: GradeOptions
      ) => CoreResult<ResultIssue<Default, P>>
    : (...args: never) => never;

  #grade(
    text: string,
    options?: GradeOptions
  ): CoreResult<ResultIssue<Default, P>> {
    if (this.#async) throw new TypeError(errorMessage('asyncGrade'));
    if (this.#plugins.scoped.length) {
      const session = this.#session({ historyBytes: 0 }, true);
      try {
        const { result } = session.update(text, options);
        return { ...result, score: result.score! };
      } finally {
        session.dispose();
      }
    }
    const opaque = readOptions(text, options);
    const { analysis, total } = this.#analyze({ text, opaque });
    const found = runPlugins(this.#plugins.local, analysis);
    const issues = opaque.length ? outsideOpaque(found, opaque) : found;
    const { counts } = analysis;
    const score = !counts.words
      ? 0
      : this.#scoreDocument
        ? this.#document(analysis, issues)
        : Math.round(total / counts.words);
    return {
      score,
      counts: this.#exposesAnalysis ? { ...counts } : counts,
      issues: issues as ResultIssue<Default, P>[],
    };
  }
}

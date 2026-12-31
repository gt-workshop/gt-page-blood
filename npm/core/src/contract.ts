export type Difficulty = 'hard' | 'veryHard';

/** Half-open UTF-16 offsets in the original text, relative to the current unit. */
export type TextRange = { readonly start: number; readonly end: number };

export interface GradeOptions {
  /** Ordered, nonoverlapping ranges to read as one word each, such as inline
   * code. Their contents add no difficulty, sentence breaks or findings. */
  readonly opaque: readonly TextRange[];
}

export type IssueMap<K extends PropertyKey = string> = Record<K, object | null>;
// Only unprocessed plugin findings carry local names.
export type QualifiedType = `${string}.${string}`;
export type CoreIssue<Kind extends string = QualifiedType> = {
  type: Kind;
  range: TextRange;
  data?: object;
};

/** Local names within a plugin. Null indicates an issue without data. */
export type Issue<M extends IssueMap<keyof M> = IssueMap> =
  string extends keyof M
    ? CoreIssue<string>
    : {
        [K in keyof M & string]: {
          type: K;
          range: TextRange;
        } & (M[K] extends null ? { data?: never } : { data: M[K] });
      }[keyof M & string];

export type Counts = {
  letters: number;
  words: number;
  sentences: number;
};

export type CoreResult<I extends CoreIssue = CoreIssue> = {
  /** Approximate grade from 1 to 18. Zero means no words. */
  score: number;
  counts: Counts;
  /** Complete findings in input order. Ranges may overlap. */
  issues: I[];
};

// Keep the types in PluginContext structural. A library exporting a grader
// with inline plugins needs to emit their inferred parameters in its .d.ts.
/** Half-open UTF-16 offsets in the original document, even for later sentences. */
export type WordSpan = {
  start: number;
  end: number;
  /** Optional normalized form for scoring and matching. Defaults to the normalized source text. */
  form?: string;
};

/** A sentence's original UTF-16 range and its words in document order. */
export interface SentenceSpan {
  start: number;
  end: number;
  words: Iterable<WordSpan>;
}

/** "line" promises independent lines. An object also permits restarting at
 * a confirmed sentence boundary after a space, given this much lookahead. */
export type IncrementalContext =
  | 'line'
  | { readonly words: number; readonly codeUnits: number };

/** A plain segmenter always sees the entire document. */
export type Segmenter = ((
  text: string,
  locale: string
) => Iterable<SentenceSpan>) & {
  readonly incremental?: IncrementalContext;
};

/** Validated spans supplied to sentence rules and scoring functions. */
export type GradedWord = Required<WordSpan> & {
  /** Set on a word read from an `opaque` range. Absent on other words. */
  opaque?: true;
};

export interface GradedSentence extends SentenceSpan {
  words: GradedWord[];
}

/** Original ranges and normalized word forms shared by scoring and plugins. */
export type AnalyzedSentence = {
  readonly start: number;
  readonly end: number;
  readonly words: readonly Readonly<GradedWord>[];
};

export type ScoredSentence = AnalyzedSentence & {
  /** Unrounded sentence score, independent of document scoring. */
  readonly score: number;
};

export type Analysis = {
  readonly text: string;
  readonly locale: string;
  readonly counts: Readonly<Counts>;
  readonly sentences: readonly ScoredSentence[];
};

export interface ScoringContext<
  I extends CoreIssue = CoreIssue,
> extends Analysis {
  /** Validated findings in the same order as the returned result. */
  readonly issues: readonly Readonly<I>[];
}

export interface GraderScoring<I extends CoreIssue = CoreIssue> {
  /** Async plugin names needed by document(). Defaults to all of them. */
  dependsOn?: readonly string[];
  /** Return a finite score from 1 to 18 for each nonempty sentence. Offsets
   * address the supplied text, which is normally the whole document. */
  sentence?: (sentence: AnalyzedSentence, text: string) => number;
  /** Grade the document once after plugins finish. Skipped for zero words. */
  document?: (context: ScoringContext<I>) => number;
}

/** Grades and minimum length for flagging a sentence as hard to read. */
export interface DifficultyOptions {
  readonly hard: number;
  readonly veryHard: number;
  readonly minWords: number;
}

export type Rule = (
  text: string,
  sentence: AnalyzedSentence
) => Iterable<{ start: number; end: number }>;

export interface Language<Kind extends string = string> {
  readonly locale: string;
  readonly segmenter?: Segmenter;
  /** Select each rule's public namespace independently of compilation. */
  readonly ruleNamespace?: (name: string, rule: Rule) => string;
  /** Callbacks safe to run on a fragment with offsets relative to that fragment.
   * Unlisted rules, compilers and sentence scorers need the whole document. */
  readonly blockLocal?: readonly (
    | Rule
    | NonNullable<GraderScoring['sentence']>
    | NonNullable<Language['compileRules']>
  )[];
  readonly normalizeWord?: (token: string, locale: string) => string;
  /** Reading grades are language-specific, so core supplies no formula. */
  readonly scoring?: GraderScoring;
  /** Enable the default sentence difficulty checks at these grades. */
  readonly difficulty?: DifficultyOptions;
  readonly rules?: Readonly<Partial<Record<Kind, Rule>>>;
  /** Optionally run the selected rules together. Return undefined to run them separately. */
  readonly compileRules?: (
    selected: ReadonlyMap<string, Rule>
  ) =>
    | ((
        text: string,
        sentence: AnalyzedSentence
      ) => Iterable<TextRange & { type: string }>)
    | undefined;
}

/** Custom scopes return absolute, nonempty ranges in the source document. */
export type Scope =
  | 'word'
  | 'sentence'
  | 'paragraph'
  | 'document'
  | ((analysis: Analysis) => Iterable<TextRange>);

export type PluginContext<S extends Scope = Scope> = {
  readonly text: string;
  readonly locale: string;
  readonly range: TextRange;
} & (S extends 'word'
  ? { readonly word: Readonly<GradedWord> }
  : S extends 'sentence'
    ? { readonly sentence: ScoredSentence }
    : Analysis);

export type PluginOptions<S extends Scope, N extends string = string> = {
  readonly name: N;
  readonly scope: S;
  readonly cache?: boolean;
  /** A getter can change this key to invalidate results on the next edit. */
  readonly cacheVersion?: string;
};

export type SyncPlugin<
  M extends IssueMap<keyof M> = IssueMap,
  S extends Scope = Scope,
  N extends string = string,
> = PluginOptions<S, N> & {
  readonly mode: 'sync';
  // A named custom plugin cannot silently erase a built-in's prefix.
  readonly namespace?: string extends N ? string : never;
  run(context: PluginContext<S>): Iterable<Issue<M>>;
};

type AsyncOptions<S extends Scope, N extends string> = PluginOptions<S, N> & {
  readonly mode: 'async';
  /** Delay requests during editing. One-shot grading and flush skip this delay. */
  readonly debounce?: number;
  readonly concurrency?: number;
};

export type AsyncPlugin<
  M extends IssueMap<keyof M> = IssueMap,
  S extends Scope = Scope,
  N extends string = string,
> = AsyncOptions<S, N> & {
  run(
    context: PluginContext<S> & { readonly signal: AbortSignal }
  ): Promise<Iterable<Issue<M>>>;
};

export type BatchPlugin<
  M extends IssueMap<keyof M> = IssueMap,
  S extends Scope = Scope,
  N extends string = string,
> = AsyncOptions<S, N> & {
  readonly batchSize: number;
  /** One result for each input, in order. */
  runBatch(batch: {
    readonly texts: readonly string[];
    readonly locale: string;
    readonly signal: AbortSignal;
  }): Promise<readonly Iterable<Issue<M>>[]>;
};

export type Plugin<
  M extends IssueMap<keyof M> = IssueMap,
  S extends Scope = Scope,
  N extends string = string,
> = SyncPlugin<M, S, N> | AsyncPlugin<M, S, N> | BatchPlugin<M, S, N>;

type NamespacedPlugin<
  M extends IssueMap<keyof M>,
  S extends Scope,
  N extends string,
  NS extends string,
> = Omit<SyncPlugin<M, S, N>, 'namespace'> & { readonly namespace: NS };

/** Contextually type run() while keeping the literal name, mode and scope. */
export function definePlugin<M extends IssueMap<keyof M>>() {
  function define<
    const N extends string,
    S extends Scope,
    const NS extends string,
  >(plugin: NamespacedPlugin<M, S, N, NS>): NamespacedPlugin<M, S, N, NS>;
  function define<const N extends string, S extends Scope>(
    plugin: SyncPlugin<M, S, N>
  ): SyncPlugin<M, S, N>;
  function define<const N extends string, S extends Scope>(
    plugin: AsyncPlugin<M, S, N>
  ): AsyncPlugin<M, S, N>;
  function define<const N extends string, S extends Scope>(
    plugin: BatchPlugin<M, S, N>
  ): BatchPlugin<M, S, N>;
  function define(plugin: Plugin<M>) {
    return plugin;
  }
  return define;
}

type Qualified<N extends string, I> = I extends Issue
  ? { type: `${N}.${I['type']}`; range: TextRange } & Pick<I, keyof I & 'data'>
  : never;
type PluginIssues<P> = P extends Plugin
  ? Qualified<
      P extends {
        readonly mode: 'sync';
        readonly namespace: infer NS extends string;
      }
        ? NS
        : P['name'],
      P extends { run(...args: never[]): infer R }
        ? Awaited<R> extends Iterable<infer I>
          ? I
          : never
        : P extends { runBatch(...args: never[]): infer B }
          ? Awaited<B> extends readonly Iterable<infer I>[]
            ? I
            : never
          : never
    >
  : never;

export type PluginList = readonly Plugin[];
// Omitting plugins is safe only if the result can represent every default
// issue, including the absence of metadata.
type NeedsPlugins<P extends PluginList, K extends QualifiedType> =
  { type: K; range: TextRange } extends ResultIssue<K, P> ? false : true;
type PluginTuple<P extends PluginList> = { [I in keyof P]: P[I] };

// Keep the contextually typed options tuple unconditional. Wrapping it in a
// conditional type would lose inline run() metadata in scoring.document.
// When defaults are unsafe, require one argument with an explicit plugin list.
export type GraderArgs<
  P extends PluginList,
  K extends QualifiedType,
  Options,
> = [options?: Options] & {
  length: NeedsPlugins<P, K> extends true ? 1 : 0 | 1;
  [index: number]: NeedsPlugins<P, K> extends true
    ? { plugins: PluginTuple<P> }
    : unknown;
};

export type ResultIssue<K extends QualifiedType, P extends PluginList> = [
  P,
] extends [never]
  ? CoreIssue<K>
  : PluginIssues<P[number]>;
export type CanGrade<P extends PluginList> =
  Extract<NonNullable<P>[number], { mode: 'async' }> extends never
    ? true
    : false;

/** Language selection before any per-grader plugin, segmenter or scoring overrides. */
export interface LocaleResolution {
  /** Original tag, or null when the caller chose the default. */
  readonly requested: string | null;
  /** Canonical tag used by the grader and passed to callbacks. */
  readonly locale: string;
  /** Matched configuration's canonical tag. Null means the caller's own scoring is in use. */
  readonly language: string | null;
}

export interface CoreOptions<
  Kind extends string = string,
  P extends PluginList = PluginList,
  Default extends QualifiedType = DefaultKinds<Kind>,
> {
  locale?: string;
  /** Map additional tags directly to registered language configurations. */
  localeAliases?: Readonly<Record<string, string>>;
  languages?: readonly Language<Kind>[];
  segmenter?: 'intl' | Segmenter;
  /** Replaces the locale's plugins. An empty list disables all findings. */
  // Infer the tuple from plugin definitions before typing the document scorer.
  plugins?: PluginTuple<P>;
  scoring?: GraderScoring<ResultIssue<Default, NoInfer<P>>>;
}
export type CoreGraderOptions<
  Kind extends string = string,
  P extends PluginList = PluginList,
  Default extends QualifiedType = DefaultKinds<Kind>,
> = CoreOptions<Kind, P, Default> &
  (NeedsPlugins<P, Default> extends true ? { plugins: P } : unknown);
export type DefaultKinds<Kind extends string> =
  | `difficulty.${Difficulty}`
  | `${string}.${Kind}`;

export type SessionOptions = {
  /** Called when a subscriber fails, without interrupting the other listeners. */
  onListenerError?: (cause: unknown) => void;
  /** Estimated byte budget shared by inactive units. Defaults to 8 MiB. */
  historyBytes?: number;
  /** Maximum simultaneous asynchronous requests. Defaults to four. */
  concurrency?: number;
};

export type SessionSnapshot<I extends CoreIssue = CoreIssue> = {
  revision: number;
  result: { score: number | null; counts: Counts; issues: I[] };
  pending: string[];
  errors: { plugin: string; message: string }[];
};

export type GradingSession<I extends CoreIssue = CoreIssue> = {
  /** Replace the document and all its opaque ranges. */
  update(text: string, options?: GradeOptions): SessionSnapshot<I>;
  /** Replace [from, to) in the previous text, using UTF-16 offsets. */
  apply(edit: {
    from: number;
    to: number;
    insert: string;
    /** Ranges within insert. Omit to extend a range when typing inside it. */
    opaque?: readonly TextRange[];
  }): SessionSnapshot<I>;
  subscribe(listener: (snapshot: SessionSnapshot<I>) => void): () => void;
  /** Retry failed asynchronous checks for the current document. */
  retryFailed(): SessionSnapshot<I>;
  flush(): Promise<SessionSnapshot<I>>;
  dispose(): void;
};

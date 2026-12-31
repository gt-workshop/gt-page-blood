// The declarations of the Blood code are the source of these types. What stands
// here is what Blood can't say: the names and data of issues that TypeScript
// infers from plugins, and what a plugin gets for its scope.
import type { Difficulty } from '../../build/grader/core.js';
import type {
  AsyncPlugin as AsyncShape,
  BatchPlugin as BatchShape,
  GraderOptions as OptionsShape,
  GraderScoring as ScoringShape,
  GradingSession as SessionShape,
  Issue as IssueShape,
  LanguageOptions,
  ReadabilityResult as ResultShape,
  Rule,
  Scope,
  SentenceContext,
  SessionSnapshot as SnapshotShape,
  SyncPlugin as SyncShape,
  TextContext,
  WordContext,
} from '../../build/npm/core.js';

export type IssueMap<K extends PropertyKey = string> = Record<K, object | null>;
// Only unprocessed plugin findings carry local names.
export type QualifiedType = `${string}.${string}`;
export type CoreIssue<Kind extends string = QualifiedType> = IssueShape<Kind>;

/** Local names within a plugin. Null indicates an issue without data. */
export type Issue<M extends IssueMap<keyof M> = IssueMap> =
  string extends keyof M
    ? CoreIssue<string>
    : {
        [K in keyof M & string]: Omit<IssueShape<K>, 'data'> &
          (M[K] extends null ? { data?: never } : { data: M[K] });
      }[keyof M & string];

export type ReadabilityResult<I extends CoreIssue = CoreIssue> = ResultShape<I>;
export type SessionSnapshot<I extends CoreIssue = CoreIssue> = SnapshotShape<I>;
export type GradingSession<I extends CoreIssue = CoreIssue> = SessionShape<I>;
export type GraderScoring<I extends CoreIssue = CoreIssue> = ScoringShape<I>;

export type Language<Kind extends string = string> = LanguageOptions<
  Readonly<Partial<Record<Kind, Rule>>>,
  CoreIssue
>;

/** What a plugin gets for each input of its scope. */
export type PluginContext<S extends Scope = Scope> = S extends 'word'
  ? WordContext
  : S extends 'sentence'
    ? SentenceContext
    : TextContext;

// TypeScript compares two uses of an object type by their arguments, and a map
// of issues can't tell whether one plugin fits another. It compares an
// intersection by what is in it.
type Named<N extends string> = { readonly name: N };

export type SyncPlugin<
  M extends IssueMap<keyof M> = IssueMap,
  S extends Scope = Scope,
  N extends string = string,
> = Named<N> &
  SyncShape<
    N,
    S,
    // A named custom plugin cannot silently erase a built-in's prefix.
    string extends N ? string : never,
    PluginContext<S>,
    Iterable<Issue<M>>
  >;

export type AsyncPlugin<
  M extends IssueMap<keyof M> = IssueMap,
  S extends Scope = Scope,
  N extends string = string,
> = Named<N> & AsyncShape<N, S, PluginContext<S>, Issue<M>>;

export type BatchPlugin<
  M extends IssueMap<keyof M> = IssueMap,
  S extends Scope = Scope,
  N extends string = string,
> = Named<N> & BatchShape<N, S, Issue<M>>;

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
  ? Omit<IssueShape<`${N}.${I['type']}`>, 'data'> & Pick<I, keyof I & 'data'>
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
  Omit<IssueShape<K>, 'data'> extends ResultIssue<K, P> ? false : true;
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

export type DefaultKinds<Kind extends string> =
  | `difficulty.${Difficulty}`
  | `${string}.${Kind}`;

export type CoreOptions<
  Kind extends string = string,
  P extends PluginList = PluginList,
  Default extends QualifiedType = DefaultKinds<Kind>,
> = OptionsShape<
  Language<Kind>,
  // Infer the tuple from plugin definitions before typing the document scorer.
  PluginTuple<P>,
  ResultIssue<Default, NoInfer<P>>
>;
export type GraderOptions<
  Kind extends string = string,
  P extends PluginList = PluginList,
  Default extends QualifiedType = DefaultKinds<Kind>,
> = CoreOptions<Kind, P, Default> &
  (NeedsPlugins<P, Default> extends true ? { plugins: P } : unknown);

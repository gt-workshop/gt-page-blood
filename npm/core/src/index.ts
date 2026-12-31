import type {
  CoreOptions,
  GraderArgs,
  PluginList,
  DefaultKinds,
} from './contract.js';
import { BaseGrader } from './engine.js';

export { defineLanguage, defineSegmenter } from './locale.js';
export { sentenceDifficulty } from './difficulty.js';
export { passages } from './passage.js';
export { definePlugin } from './contract.js';
export type {
  AsyncPlugin,
  BatchPlugin,
  CoreGraderOptions as GraderOptions,
  CoreResult as ReadabilityResult,
  Counts,
  DifficultyOptions,
  GradeOptions,
  GraderScoring,
  GradingSession,
  IncrementalContext,
  Issue,
  Language,
  LocaleResolution,
  Plugin,
  PluginContext,
  Rule,
  Scope,
  Segmenter,
  SentenceSpan,
  SessionOptions,
  SessionSnapshot,
  SyncPlugin,
  TextRange,
  WordSpan,
} from './contract.js';

/** Register only the languages supplied for this grader. */
export class Grader<
  Kind extends string = never,
  const in out P extends PluginList = never,
> extends BaseGrader<Kind, P> {
  constructor(
    ...[options = {}]: GraderArgs<P, DefaultKinds<Kind>, CoreOptions<Kind, P>>
  ) {
    super(options);
  }
}

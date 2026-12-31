import { defineLanguage as checkLanguage } from '../../build/npm/core.js';
import type {
  CoreOptions,
  DefaultKinds,
  GraderArgs,
  Language,
  PluginList,
} from './contract.js';
import { BaseGrader } from './grader.js';

export {
  defineSegmenter,
  passages,
  sentenceDifficulty,
} from '../../build/npm/core.js';
export type {
  Counts,
  TextRange,
  Thresholds as DifficultyOptions,
} from '../../build/grader/core.js';
export type {
  GradeOptions,
  IncrementalContext,
  LocaleResolution,
  Rule,
  Scope,
  Segmenter,
  SentenceSpan,
  SessionOptions,
  WordSpan,
} from '../../build/npm/core.js';
export { definePlugin } from './contract.js';
export type {
  AsyncPlugin,
  BatchPlugin,
  GraderOptions,
  GraderScoring,
  GradingSession,
  Issue,
  Language,
  Plugin,
  PluginContext,
  ReadabilityResult,
  SessionSnapshot,
  SyncPlugin,
} from './contract.js';

/** Validate and freeze a configuration without registering it globally. */
export function defineLanguage<const L extends Language>(
  language: L
): Readonly<L> {
  return checkLanguage(language);
}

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

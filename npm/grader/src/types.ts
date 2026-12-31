import type { Difficulty, TextRange } from '../../build/grader/core.js';
import type { Rule } from '../../build/grader/en.js';
import type {
  CoreOptions,
  PluginList,
  ReadabilityResult as Result,
} from '../../core/src/contract.js';

export type IssueType = Difficulty | Rule;
export type Label = { type: IssueType; start: number; end: number };
export type BuiltInType = `difficulty.${Difficulty}` | `english.${Rule}`;
export type GraderOptions<P extends PluginList = PluginList> = Omit<
  CoreOptions<Rule, P, BuiltInType>,
  'languages'
>;
/** The default grader's result. None of its issues has data. */
export type ReadabilityResult = Result<{ type: BuiltInType; range: TextRange }>;

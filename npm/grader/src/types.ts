import type { Difficulty, TextRange } from '../../build/grader/core.js';
import type {
  OPTIONAL_RULES,
  Rule as RuleType,
} from '../../build/grader/en.js';
import type {
  CoreOptions,
  PluginList,
  ReadabilityResult as Result,
} from '../../core/src/contract.js';

export type { RuleType };
export type IssueType = Difficulty | RuleType;
export type Label = { type: IssueType; start: number; end: number };
/** Issues from the default checks. Optional checks add their own types. */
export type BuiltInType =
  | `difficulty.${Difficulty}`
  | `english.${Exclude<RuleType, (typeof OPTIONAL_RULES)[number]>}`;
export type GraderOptions<P extends PluginList = PluginList> = Omit<
  CoreOptions<RuleType, P, BuiltInType>,
  'languages'
>;
/** The default grader's result. None of its issues has data. */
export type ReadabilityResult = Result<{ type: BuiltInType; range: TextRange }>;

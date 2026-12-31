import type { enUS } from '@gt-grader/en-us';
import type {
  CoreOptions,
  CoreResult,
  TextRange,
  Difficulty,
  PluginList,
} from '../../core/src/contract.js';

export type RuleType = keyof typeof enUS.rules;

export type IssueType = Difficulty | RuleType;
export type Label = { type: IssueType; start: number; end: number };
export type BuiltInType = `difficulty.${Difficulty}` | `english.${RuleType}`;
export type GraderOptions<P extends PluginList = PluginList> = Omit<
  CoreOptions<RuleType, P, BuiltInType>,
  'languages'
>;

export type ReadabilityResult = CoreResult<{
  type: BuiltInType;
  range: TextRange;
}>;

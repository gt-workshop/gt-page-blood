import type { Rule } from '../../build/grader/en.js';
import type { GradeOptions } from '../../build/npm/core.js';
import type { GraderArgs, PluginList } from '../../core/src/contract.js';
import { BaseGrader } from '../../core/src/grader.js';
import { enUS } from '../../en_us/src/index.js';
import type {
  BuiltInType,
  GraderOptions,
  ReadabilityResult as DefaultResult,
} from './types.js';

export type { GradeOptions, LocaleResolution } from '../../build/npm/core.js';
export type {
  GradingSession,
  ReadabilityResult,
  SessionSnapshot,
} from '../../core/src/contract.js';
export type { GraderOptions } from './types.js';

// Plain English means the one bundled configuration. Other regions, such as
// en-GB, stay unconfigured instead of being graded as US English.
const bundled = { language: enUS, alias: 'en' };

/** Grade with the bundled US English configuration by default. */
export class Grader<
  const in out P extends PluginList = never,
> extends BaseGrader<Rule, P, BuiltInType> {
  constructor(...[options = {}]: GraderArgs<P, BuiltInType, GraderOptions<P>>) {
    super(options, bundled);
  }
}

const defaultGrader = new Grader();

/** Grade one document with the US English defaults. */
export function grade(text: string, options?: GradeOptions): DefaultResult {
  return defaultGrader.grade(text, options);
}

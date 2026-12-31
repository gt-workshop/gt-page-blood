import {
  Grader_grade as gradeOnce,
  Grader_new as newGrader,
  createSession,
  gradeLater,
  type Bundled,
  type GradeOptions,
  type LocaleResolution,
  type SessionOptions,
} from '../../build/npm/core.js';
import type {
  CanGrade,
  CoreOptions,
  DefaultKinds,
  GradingSession,
  Language,
  PluginList,
  QualifiedType,
  ReadabilityResult,
  ResultIssue,
} from './contract.js';

/** Reusable grader. Only explicit sessions retain document state. */
export abstract class BaseGrader<
  Kind extends string,
  P extends PluginList,
  Default extends QualifiedType = DefaultKinds<Kind>,
> {
  readonly #grader;

  protected constructor(
    options: CoreOptions<Kind, P, Default>,
    bundled?: Bundled<Language<Kind>>
  ) {
    const grader = newGrader(options, bundled);
    this.#grader = grader;
    // The type says whether the plugins allow this. The grader checks it too.
    this.grade = ((text: string, settings?: GradeOptions) =>
      gradeOnce(grader, text, settings)) as typeof this.grade;
  }

  /** Inspect language selection without grading a document. */
  get localeResolution(): LocaleResolution {
    return this.#grader.resolution;
  }

  createSession(
    options?: SessionOptions
  ): GradingSession<ResultIssue<Default, P>> {
    return createSession(this.#grader, options);
  }

  gradeAsync(
    text: string,
    options?: GradeOptions
  ): Promise<ReadabilityResult<ResultIssue<Default, P>>> {
    return gradeLater(this.#grader, text, options);
  }

  /** A grader with any asynchronous plugin must use gradeAsync or a session. */
  readonly grade: CanGrade<P> extends true
    ? (
        text: string,
        options?: GradeOptions
      ) => ReadabilityResult<ResultIssue<Default, P>>
    : (...args: never) => never;
}

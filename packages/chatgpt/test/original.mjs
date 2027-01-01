// The original's checks, queue and review. What they take from gt-grader comes from its last TypeScript version,
// because that one is always installed and this repository's own may not be built yet.
import { registerHooks } from 'node:module';

registerHooks({
  resolve: (name, context, next) =>
    /^gt-grader(\/|$)/.test(name)
      ? next(name.replace('gt-grader', 'gt-grader-typescript'), {
          ...context,
          parentURL: import.meta.url,
        })
      : next(name, context),
});
const page = '../../../apps/page/src/';
export const { analyze } = await import(page + 'grading/analyze.ts');
export const { projectWith } = await import(page + 'grading/projection.ts');
export const { fixPassage, fixSession } = await import(
  page + 'editor/fixes.ts'
);
export const { reviewProblems } = await import(page + 'editor/fixReview.ts');
export const { schema } = await import(page + 'editor/schema.ts');
export const { textChanges } = await import(page + 'editor/textChanges.ts');

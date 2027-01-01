import { Grader } from 'gt-grader';
import { adverb, defaultPlugins } from 'gt-grader/plugins';

// Include the adverb check, which is off by default.
export const everyCheck = new Grader({
  plugins: [...defaultPlugins, adverb()],
});

type IssueType = ReturnType<typeof everyCheck.grade>['issues'][number]['type'];

export function findings(text: string, type: IssueType) {
  return everyCheck
    .grade(text)
    .issues.filter((issue) => issue.type === type)
    .map(({ range }) => text.slice(range.start, range.end));
}

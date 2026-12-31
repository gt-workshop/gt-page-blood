import { grade } from 'gt-grader';

type BuiltInType = ReturnType<typeof grade>['issues'][number]['type'];

export function findings(text: string, type: BuiltInType) {
  return grade(text)
    .issues.filter((issue) => issue.type === type)
    .map(({ range }) => text.slice(range.start, range.end));
}

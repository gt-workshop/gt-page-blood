// Programs that were collected because they once went wrong, or might. Each file is about one subject.
import { readdirSync, readFileSync } from 'node:fs';

const folder = new URL('cases/', import.meta.url);

/** The programs of a file, one in each line. A line that starts with two spaces goes on with the one before. */
const programsIn = (file) =>
  readFileSync(new URL(file, folder), 'utf8')
    .trimEnd()
    .split(/\n(?! {2})/)
    .map((program) => program.replaceAll('\n  ', '\n'));

/** Each subject with its programs. Those about what is `old` aren't strict, as in the code for `Function`. */
export const CASES = readdirSync(folder).map((file) => ({
  subject: file.replace('.txt', ''),
  strict: file !== 'old.txt',
  programs: programsIn(file),
}));

// Says what a night has found, with a command that plays each of it again: on the page of its run, and in one issue that is
// open until a night is green. The last job of random.yml calls it. By hand it only prints what it would say:
//
//   GITHUB_REPOSITORY=gt-workshop/gt-page-blood GITHUB_RUN_ID=53161339746 node scripts/night.mjs
import { appendFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

const {
  GITHUB_API_URL = 'https://api.github.com',
  GITHUB_REPOSITORY,
  GITHUB_RUN_ID,
  GITHUB_STEP_SUMMARY,
  GITHUB_TOKEN,
} = process.env;
const { values } = parseArgs({ options: { issue: { type: 'boolean' } } });
/** How the text of the issue begins, which nobody sees. */
const MARK = '<!-- scripts/night.mjs keeps this issue -->';

async function ask(path, change = {}) {
  const url = `${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}${path}`;
  const response = await fetch(url, {
    ...change,
    headers: {
      accept: 'application/vnd.github+json',
      ...(GITHUB_TOKEN && { authorization: `Bearer ${GITHUB_TOKEN}` }),
    },
  });
  if (!response.ok)
    throw new Error(`${url}: ${response.status} ${await response.text()}`);
  return response.json();
}

/** What a test is called can have any sign in it, and nobody should hear of an issue because of that. */
const quote = (text) => `\`${text.replaceAll('`', "'")}\``;

/** What a job has said about the tests that failed, and about its Chrome. One that broke off has only its log. */
async function describe({ id, name, html_url: log, labels }) {
  const notes = await ask(`/check-runs/${id}/annotations?per_page=100`);
  const found = notes.filter(
    ({ annotation_level: level, path }) =>
      level === 'failure' && path !== '.github'
  );
  const text = found.map(
    ({ title, message }) => `${quote(title)}\n\`\`\`sh\n${message}\n\`\`\``
  );
  if (!found.length) text.push('It names no test. Its log says more.');
  const where = `**${name}** on ${labels.join(', ')}, [log](${log})`;
  return {
    /** What random.yml says in a job that has another Chrome than every check. */
    chrome: notes.find(({ title }) => title === 'Chrome')?.message,
    count: found.length || 1,
    text: [where, ...text].join('\n\n'),
  };
}

const run = await ask(`/actions/runs/${GITHUB_RUN_ID}`);
const { jobs } = await ask(
  `/actions/runs/${GITHUB_RUN_ID}/attempts/${run.run_attempt}/jobs?per_page=100`
);
// The job that runs this has no conclusion yet.
const failed = jobs.filter(
  ({ conclusion }) => conclusion && !['success', 'skipped'].includes(conclusion)
);
const told = await Promise.all(failed.map(describe));
const inNewest = told.filter(({ chrome }) => chrome);
const others = told.filter(({ chrome }) => !chrome);
const sum = (jobs) => jobs.reduce((all, { count }) => all + count, 0);
const night = run.run_started_at.slice(0, 10);
const counts = [
  others.length && `${sum(others)}`,
  inNewest.length && `${sum(inNewest)} only in the newest Chrome`,
].filter(Boolean);
const title = counts.length
  ? `Tests that failed in the night of ${night}: ${counts.join(', and ')}`
  : `No test failed in the night of ${night}`;

/** These jobs play what every check plays, so the check of the same commit says whether their Chrome is the reason. */
async function aboutNewest() {
  const { workflow_runs: checks } = await ask(
    `/actions/workflows/check.yml/runs?head_sha=${run.head_sha}`
  );
  const passed = checks.find(({ conclusion }) => conclusion === 'success');
  const reason = passed
    ? `[The check of this commit](${passed.html_url}) has passed, so only the other Chrome can be the reason, which people get in a few weeks.`
    : 'No check of this commit has passed, so look at that first.';
  return `## Only in the newest Chrome\n\n${inNewest[0].chrome}. Both try the same. ${reason}`;
}

const commit = `[${run.head_sha.slice(0, 8)}](${run.html_url.replace(/actions.*/, `commit/${run.head_sha}`)})`;
const text = [
  `[The night of ${night}](${run.html_url}) tried input on ${commit} that no check has tried before. ${
    counts.length
      ? 'What it finds was mostly wrong before that commit. Each command plays one of these again.'
      : 'All of it worked.'
  }`,
  ...others.map((one) => one.text),
  ...(inNewest.length ? [await aboutNewest()] : []),
  ...inNewest.map((one) => one.text),
]
  .join('\n\n')
  .replaceAll('@', '(at)');
console.log(`${title}\n\n${text}`);
if (GITHUB_STEP_SUMMARY)
  appendFileSync(GITHUB_STEP_SUMMARY, `# ${title}\n\n${text}\n`);
if (values.issue) await keepIssue();

async function keepIssue() {
  const { has_issues: hasIssues } = await ask('');
  if (!hasIssues) return console.log('This repository has no issues');
  const all = await ask(
    '/issues?state=all&creator=github-actions%5Bbot%5D&sort=created&direction=asc&per_page=100'
  );
  const issue = all.find(({ body }) => body?.startsWith(MARK));
  if (!issue && !counts.length) return;
  const state = counts.length ? 'open' : 'closed';
  // GitHub takes 65,536 characters.
  const body = `${MARK}\n${text}`.slice(0, 65_000);
  await (issue
    ? ask(`/issues/${issue.number}`, {
        method: 'PATCH',
        body: JSON.stringify({ title, body, state }),
      })
    : ask('/issues', {
        method: 'POST',
        body: JSON.stringify({ title, body }),
      }));
}

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const script = fileURLToPath(new URL('night.mjs', import.meta.url));
const AT = 'https://github.com/gt-workshop/gt-page-blood';
const MARK = '<!-- scripts/night.mjs keeps this issue -->';
const WEB = { id: 1, name: 'pnpm check web', conclusion: 'success' };
const JS = { id: 2, name: 'pnpm check:blood js', conclusion: 'failure' };
const NEWEST = { ...JS, id: 3, name: `${JS.name} in the newest Chrome` };
const REPORT = { id: 4, name: 'report', conclusion: null };
const failure = {
  path: 'packages/doc/test/a.mjs',
  annotation_level: 'failure',
};
/** What GitHub says itself about a job that failed. */
const EXIT = {
  ...failure,
  path: '.github',
  title: '',
  message: 'Process completed with exit code 1.',
};
const NOTES = {
  2: [
    EXIT,
    { ...failure, title: 'a `b` @c', message: 'SEED=1 node --test a.mjs' },
    { ...failure, title: 'd', message: 'SEED=2 node --test a.mjs' },
  ],
  3: [
    {
      title: 'Chrome',
      message: 'This is Chrome 2',
      annotation_level: 'notice',
    },
    EXIT,
  ],
};

/** Lets the night report to a GitHub with these jobs, issues and checks. Says what it has changed there, and what it printed. */
async function report(t, jobs, { issues = [], checks = [], ...repository }) {
  const changes = [];
  const all = [WEB, ...jobs, REPORT].map((job) => ({
    ...job,
    labels: ['ubuntu-latest'],
    html_url: `${AT}/actions/runs/5/job/${job.id}`,
  }));
  const answers = {
    '': { has_issues: true, ...repository },
    '/actions/runs/5': {
      run_attempt: 2,
      head_sha: '0123456789abcdef',
      run_started_at: '2027-01-02T08:23:00Z',
      html_url: `${AT}/actions/runs/5`,
    },
    '/actions/runs/5/attempts/2/jobs': { jobs: all },
    '/actions/workflows/check.yml/runs': { workflow_runs: checks },
    '/issues': issues,
  };
  const server = createServer(async (request, response) => {
    const path = request.url.replace('/repos/us/page', '').split('?')[0];
    const [, job] = /^\/check-runs\/(\d+)\/annotations$/.exec(path) ?? [];
    let answer = job ? NOTES[job] : answers[path];
    if (request.method !== 'GET') {
      const body = await new Response(request).json();
      changes.push({ change: `${request.method} ${path}`, ...body });
      answer = {};
    }
    response.statusCode = answer ? 200 : 404;
    response.end(JSON.stringify(answer ?? {}));
  }).listen(0, 'localhost');
  t.after(() => server.close());
  await once(server, 'listening');
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [script, '--issue'],
    {
      env: {
        ...process.env,
        GITHUB_API_URL: `http://localhost:${server.address().port}`,
        GITHUB_REPOSITORY: 'us/page',
        GITHUB_RUN_ID: '5',
        GITHUB_STEP_SUMMARY: '',
      },
    }
  );
  return { changes, stdout };
}

test('a red night opens the issue, or says in it what is new', async (t) => {
  const { changes } = await report(t, [JS], {});
  const title = 'Tests that failed in the night of 2027-01-02: 2';
  const body = `${MARK}
[The night of 2027-01-02](${AT}/actions/runs/5) tried input on [01234567](${AT}/commit/0123456789abcdef) that no check has tried before. What it finds was mostly wrong before that commit. Each command plays one of these again.

**pnpm check:blood js** on ubuntu-latest, [log](${AT}/actions/runs/5/job/2)

\`a 'b' (at)c\`
\`\`\`sh
SEED=1 node --test a.mjs
\`\`\`

\`d\`
\`\`\`sh
SEED=2 node --test a.mjs
\`\`\``;
  assert.deepEqual(changes, [{ change: 'POST /issues', title, body }]);
  const issues = [
    { number: 7, body: 'Somebody else wrote this' },
    { number: 8, body: `${MARK}\nThe night before` },
  ];
  assert.deepEqual((await report(t, [JS], { issues })).changes, [
    { change: 'PATCH /issues/8', title, body, state: 'open' },
  ]);
});

test('a green night closes it', async (t) => {
  const issues = [{ number: 8, body: MARK }];
  const { changes } = await report(t, [], { issues });
  assert.deepEqual(
    changes.map(({ body, ...rest }) => rest),
    [
      {
        change: 'PATCH /issues/8',
        title: 'No test failed in the night of 2027-01-02',
        state: 'closed',
      },
    ]
  );
  assert.deepEqual((await report(t, [], {})).changes, []);
});

test('what only the newest Chrome does is told apart', async (t) => {
  const checks = [{ conclusion: 'success', html_url: `${AT}/actions/runs/4` }];
  const { stdout } = await report(t, [JS, NEWEST], { checks });
  assert.match(stdout, /: 2, and 1 only in the newest Chrome\n/);
  const [, newest] = stdout.split('## Only in the newest Chrome\n');
  assert.match(
    newest,
    /^\nThis is Chrome 2\. .* has passed, so only the other/
  );
  assert.match(newest, /names no test\. Its log says more\.\n$/);
  const { stdout: unsure } = await report(t, [NEWEST], {});
  assert.match(unsure, /No check of this commit has passed/);
});

test('a repository without issues only gets the page of the run', async (t) => {
  const { changes, stdout } = await report(t, [JS], { has_issues: false });
  assert.deepEqual(changes, []);
  assert.match(stdout, /SEED=2 node --test a\.mjs/);
});

import assert from 'node:assert/strict';
import { appendFileSync, existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { cpus, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';
import { desktopLauncher, verifyBackground } from '../tests/launch.mjs';
import { compareBuilds, comparisonSummary, failedChecks } from './compare.mjs';
import { summarize, typingStages } from './metrics.mjs';
import { settle } from './settle.mjs';

const { values } = parseArgs({
  options: {
    target: { type: 'string', default: 'desktop' },
    executable: { type: 'string' },
    'base-executable': { type: 'string' },
    'base-workspace': { type: 'string' },
    runs: { type: 'string', default: '5' },
    check: { type: 'boolean' },
    json: { type: 'boolean' },
  },
});
const runs = Number(values.runs);
assert.ok(
  Number.isSafeInteger(runs) && runs > 0,
  'Use --runs <positive integer>'
);
assert.ok(
  ['desktop', 'web', 'both'].includes(values.target),
  'Use --target desktop|web|both'
);

const comparing =
  values['base-executable'] !== undefined ||
  values['base-workspace'] !== undefined;
if (comparing)
  assert.ok(
    values.target === 'desktop' &&
      values.executable &&
      values['base-executable'] &&
      values['base-workspace'],
    'Compare desktop builds with --executable, --base-executable and --base-workspace'
  );
const web = resolve(import.meta.dirname, '../../page');
const fromPage = createRequire(join(web, 'package.json'));
const channel = existsSync(chromium.executablePath()) ? 'chromium' : 'chrome';
const prose = Array.from({ length: 100 }, (_, i) =>
  i % 10 === 0
    ? 'The report was reviewed in full by the committee. We wrote.'
    : `The team recorded sample ${100000 + i} before the next morning meeting.`
).join(' ');
// The final key completes a new finding. An earlier response must not count.
const edit = ' The same paragraph was later revised';
const selector = '.ProseMirror[contenteditable=true]';

function expected(grade, text) {
  const { counts, score, issues } = grade(text);
  return {
    words: counts.words.toLocaleString('en-US') + ' words',
    score: String(score),
    issues: String(issues.length),
    passives: issues
      .filter(({ type }) => type === 'english.passive')
      .map(({ range }) => text.slice(range.start, range.end)),
  };
}

// Use one workload and probe for both builds, but check each app against
// its own grader so changes in expected findings don't invalidate the base.
function build(load, executable, versionKey) {
  const { grade } = load('gt-grader');
  const before = expected(grade, prose);
  const after = expected(grade, prose + edit);
  assert.equal(after.passives.at(-1), 'was later revised');
  return {
    before,
    after,
    versionKey,
    launch: values.target === 'web' ? undefined : desktopLauncher(executable),
  };
}

async function waitForGrade(page, report) {
  const timing = await page.waitForFunction((expected) => {
    const read = (query) => document.querySelector(query)?.textContent;
    const marks = document.querySelectorAll(
      '.ProseMirror [class~="gt-english.passive"]'
    );
    const ready =
      read('.word-count') === expected.words &&
      read('.grade-compact') === expected.score &&
      read('.writing .tally') === expected.issues &&
      marks.length === expected.passives.length &&
      expected.passives.every((word, i) => marks[i].textContent === word);
    if (ready)
      return { ms: window.bench && performance.now() - window.bench.last };
  }, report);
  return (await timing.jsonValue()).ms;
}

async function exercise(page, { before, after }) {
  const editor = page.locator(selector);
  assert.equal(
    await editor.textContent(),
    '',
    'A fresh profile must start on a blank page'
  );
  await editor.focus();
  // Time inside the renderer so Playwright round trips and key pacing are
  // excluded. A task after the next animation frame approximates presentation.
  await editor.evaluate((node) => {
    const probe = (window.bench = { keys: [] });
    node.addEventListener(
      'keydown',
      () => {
        probe.down = performance.now();
      },
      true
    );
    node.addEventListener(
      'beforeinput',
      () => {
        probe.last = performance.now();
      },
      true
    );
    node.addEventListener(
      'input',
      () => {
        if (probe.down === undefined) return;
        const key = { down: probe.down, input: performance.now() };
        probe.down = undefined;
        probe.keys.push(key);
        requestAnimationFrame(() => {
          key.frame = performance.now();
          setTimeout(() => {
            key.task = performance.now();
          }, 0);
        });
      },
      true
    );
  });
  await page.keyboard.insertText(prose);
  const initialGrade = await waitForGrade(page, before);
  await page.keyboard.type(edit, { delay: 20 });
  const regrade = await waitForGrade(page, after);
  // A grade can appear before the final frame's timer fires.
  const timings = await page.waitForFunction(() => {
    const { keys } = window.bench;
    if (keys.every((key) => key.task !== undefined)) return keys;
  });
  const keys = await timings.jsonValue();
  assert.equal(
    keys.length,
    edit.length,
    'Expected one frame timing per keystroke'
  );
  assert.equal(await editor.textContent(), prose + edit);
  return {
    initialGrade,
    regrade,
    typing: keys.map(({ down, task }) => task - down),
    keyToInput: keys.map(({ down, input }) => input - down),
    inputToFrame: keys.map(({ input, frame }) => frame - input),
    frameToTask: keys.map(({ frame, task }) => task - frame),
  };
}

async function verifyWorkspace(page, desktop) {
  assert.ok(
    page
      .workers()
      .some((worker) => /\/assets\/worker-[\w-]+\.js$/.test(worker.url())),
    'The live grading worker failed to start'
  );
  assert.equal(await page.locator('.identity').textContent(), 'gt.page');
  if (!(await page.locator('.library').count()))
    await page.locator('.library-toggle').click();
  assert.equal(
    await page.getByRole('button', { name: 'Connect Google Docs' }).count(),
    1
  );
  assert.equal(
    await page.getByRole('button', { name: 'Connect ChatGPT' }).count(),
    desktop ? 1 : 0
  );
  assert.equal(
    await page.getByRole('button', { name: 'Connect GitHub' }).count(),
    desktop ? 1 : 0
  );
  assert.equal(
    await page.getByRole('button', { name: 'Connect Pangram' }).count(),
    desktop ? 1 : 0
  );
  const download = page.locator('.library .download-page');
  assert.equal(await download.count(), desktop ? 0 : 1);
  if (!desktop) {
    const os = { darwin: 'macOS', win32: 'Windows', linux: 'Linux' };
    assert.equal(
      await download.locator('span').innerText(),
      'Download for ' + os[process.platform]
    );
  }
  assert.ok(
    await page.evaluate(() =>
      performance
        .getEntriesByType('resource')
        .every(
          ({ name }) =>
            !/^https?:/.test(name) || new URL(name).origin === location.origin
        )
    ),
    'Editing loaded an external resource'
  );
}

const versions = {};
async function launch(profile, url, reopen, subject) {
  const start = performance.now();
  const app = url
    ? await chromium.launchPersistentContext(profile, {
        channel,
        headless: true,
        viewport: { width: 1280, height: 800 },
      })
    : await subject.launch(profile);
  try {
    const page = url ? app.pages()[0] : await app.firstWindow();
    page.setDefaultTimeout(15000);
    if (url) await page.goto(url, { waitUntil: 'commit' });
    await page.waitForFunction((query) => {
      const editor = document.querySelector(query);
      return editor?.isContentEditable && editor.offsetHeight > 0;
    }, selector);
    const elapsed = performance.now() - start;
    if (url) versions[channel] = app.browser().version();
    else versions[subject.versionKey] = await verifyBackground(app, profile);
    if (reopen) {
      assert.equal(
        await page.locator(selector).textContent(),
        prose + edit,
        'Draft did not survive a restart'
      );
      await waitForGrade(page, subject.after);
      return { reopen: elapsed };
    }
    const measurements = await exercise(page, subject);
    await verifyWorkspace(page, !url);
    return { coldStart: elapsed, ...measurements };
  } finally {
    await app.close();
  }
}

async function trial(subject, url) {
  const profile = await mkdtemp(join(tmpdir(), 'gt-page-bench-'));
  try {
    const first = await launch(profile, url, false, subject);
    const second = await launch(profile, url, true, subject);
    return { ...first, ...second };
  } finally {
    await rm(profile, { force: true, recursive: true, maxRetries: 3 });
  }
}

async function benchmark(target, subject) {
  const trials = [];
  let server;
  const cwd = process.cwd();
  try {
    if (target === 'web') {
      // TanStack resolves the built SSR entry against the process directory.
      process.chdir(web);
      server = await fromPage('vite').preview({
        preview: { host: '127.0.0.1', port: 0 },
        logLevel: 'error',
      });
      assert.ok(server.resolvedUrls.local[0], 'Web preview failed to start');
    }
    const url = server?.resolvedUrls.local[0];
    for (let i = 0; i < runs; i++) trials.push(await trial(subject, url));
  } finally {
    await server?.close();
    process.chdir(cwd);
  }
  return { results: summarize(trials), stages: typingStages(trials) };
}

const head = build(fromPage, values.executable, 'electron');
let comparison;
if (comparing) {
  const load = createRequire(
    resolve(values['base-workspace'], 'apps/page/package.json')
  );
  const base = build(load, values['base-executable'], 'baseElectron');
  comparison = await compareBuilds(
    (side) => trial(side === 'base' ? base : head),
    runs,
    settle
  );
}
const targets = values.target === 'both' ? ['desktop', 'web'] : [values.target];
const results = [];
const stages = {};
for (const target of targets) {
  const report = comparison
    ? comparison.rounds[0].head
    : await benchmark(target, head);
  results.push(...report.results.map((row) => ({ target, ...row })));
  stages[target] = report.stages;
}
const environment = {
  platform: process.platform,
  arch: process.arch,
  cpu: cpus()[0]?.model,
  node: process.version,
  versions,
  packaged: !!values.executable,
  runs,
  unit: 'ms',
};
if (values.json)
  console.log(
    JSON.stringify({ environment, results, stages, comparison }, null, 2)
  );
else {
  console.log(environment);
  console.table(results);
  if (comparison) {
    const summary = comparisonSummary(comparison, environment.cpu);
    console.log(summary);
    if (process.env.GITHUB_STEP_SUMMARY)
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
  } else {
    console.log('Typing stage p95 (ms)');
    console.table(stages);
  }
}
if (values.check && failedChecks(results, comparison).length) {
  process.exitCode = 1;
}

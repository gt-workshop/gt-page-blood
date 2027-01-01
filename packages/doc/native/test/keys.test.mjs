// Presses keys at random in the original's view, in Chrome, and plays the same once more with our rules, which are told
// where Chrome has the text. Everything has to be the same after every key: the document, the selection and the marks.
import { test } from 'node:test';
import { schema } from '../../test/original.mjs';
import { Chance } from '../../test/random.mjs';
import { native } from '../../../../tools/bloodjs/test/native.mjs';
import { STYLE, start } from '../../web/test/browsers.mjs';
import { bundle } from './build.mjs';
import { press, pressIn, randomKey } from './keys.mjs';

/** A new seed for every run, unless SEED says which. TIMES runs everything more often. */
const seed = Number(process.env.SEED ?? Math.floor(Math.random() * 2 ** 32));
const times = Number(process.env.TIMES ?? 1);
const only = process.env.KEYS?.split(',');
const [SESSIONS, AT_ONCE, STEPS] = [process.env.SEED ? 1 : 24 * times, 4, 30];
console.log(`SEED=${seed}`);

const OWN_STYLE = `
  .jsx-block { border: 1px solid; margin: 8px 0 } .jsx-block > .jsx-body { padding: 13px 16px } .jsx-body:empty { display: none }
  .jsx-inline { padding: 2px 4px } .jsx-inline > .jsx-controls { font-size: 12px }
  .ProseMirror img.google-image { display: inline-block; width: 30px; height: 20px }
`;

/** What there was before the step that went wrong, and two steps before it. */
function tell(steps, said) {
  const at = Number(/^step (\d+)/.exec(said)?.[1] ?? 1);
  const told = steps.slice(Math.max(0, at - 3), at + 1).map(({ doc, selection, key, set }) => {
    const act = set ? `set ${JSON.stringify(set)}` : key ? JSON.stringify(key) : 'the end';
    return `  ${schema.nodeFromJSON(doc)}\n  ${JSON.stringify(selection)} then ${act}`;
  });
  return `${said}\n${told.join('\n')}`;
}

/** What somebody did to a document, and what Chrome had before each step. */
async function record(browser, script, own) {
  const c = new Chance(own);
  const page = await browser.newPage({ viewport: { width: 700, height: 200 + c.below(500) } });
  page.on('pageerror', (error) => console.error(`SEED=${own}`, error));
  // Every session has a site and so a process of its own, because what Control-K cuts out is kept for the process.
  const body = `<!doctype html><title>Test</title><style>${STYLE}${OWN_STYLE}</style><body>`;
  const picture = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"/>';
  await page.route('**/*', (route) => {
    const isPage = route.request().resourceType() === 'document';
    return route.fulfill(isPage ? { contentType: 'text/html', body } : { contentType: 'image/svg+xml', body: picture });
  });
  await page.goto(`http://test${own}.test/`);
  await page.addScriptTag({ content: script });
  const devtools = await page.context().newCDPSession(page);
  // Chrome takes a picture that it can't show for a text.
  await page.evaluate((own) => tests.start(own), own);
  const steps = [];
  for (let i = 0; i < STEPS; i++) {
    const step = await page.evaluate(() => tests.look());
    steps.push(step);
    if (c.is(0.15)) step.set = await page.evaluate((own) => tests.select(own), c.below(2 ** 32));
    else {
      const key = only ? c.pick(only) : randomKey(c);
      step.key = press(key);
      await pressIn(page, devtools, key);
    }
  }
  steps.push(await page.evaluate(() => tests.look()));
  await page.close();
  return steps;
}

test('keys at random', { timeout: 600_000 }, async () => {
  const [script, browser] = await Promise.all([bundle('person.mjs'), start('chrome')]);
  const seeds = Array.from({ length: SESSIONS }, (_, i) => (seed + i * 7919) >>> 0);
  const sessions = [];
  const work = async () => {
    for (let own; (own = seeds.shift()) !== undefined; ) sessions.push({ own, steps: await record(browser, script, own) });
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  const ask = native('fn answer(question: str) -> str { doc.native.trial.play(question) }', ['doc.native.trial']);
  const answers = ask(sessions.map(({ steps }) => JSON.stringify(steps)));
  const wrong = answers.map((said, i) => said && `SEED=${sessions[i].own}\n${tell(sessions[i].steps, said)}`).filter(Boolean);
  if (wrong.length) throw new Error(`${wrong.length} of ${SESSIONS} sessions:\n${wrong.join('\n\n')}`);
});

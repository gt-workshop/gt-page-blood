// Sessions in Chrome, each with a document and a seed of its own, which our rules play once more.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { root } from '../../../lines/native/test/ours.mjs';
import { schema } from '../../test/original.mjs';
import { STYLE } from '../../web/test/browsers.mjs';

/**
 * New seeds for every run, unless SEED says which one, or SEEDS which ones, as in SEEDS=7,8. TIMES runs everything more
 * often, and RARE puts more into documents.
 */
const given = (process.env.SEEDS ?? process.env.SEED)?.split(',').map(Number);
const [SESSIONS, AT_ONCE] = [24 * Number(process.env.TIMES ?? 1), 4];
const first = Math.floor(Math.random() * 2 ** 32);
console.log(given ? `SEEDS=${given}` : `SEED=${first}`);

const OWN_STYLE = `
  .jsx-block { border: 1px solid; margin: 8px 0 } .jsx-block > .jsx-body { padding: 13px 16px }
  .jsx-body:empty, [data-closed] > .jsx-body { display: none }
  .jsx-inline { padding: 2px 4px } .jsx-inline > .jsx-controls { font-size: 12px }
  .ProseMirror img.google-image { display: inline-block; width: 30px; height: 20px }
`;

/** A page with a random document. */
export async function open(browser, script, own, c) {
  const page = await browser.newPage({
    viewport: { width: 700, height: 200 + c.below(500) },
  });
  page.on('pageerror', (error) => console.error(`SEED=${own}`, error));
  // Every session has a site and so a process of its own, because what Control-K cuts out is kept for the process.
  const body = `<!doctype html><title>Test</title><style>${STYLE}${OWN_STYLE}</style><body>`;
  const picture =
    '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"/>';
  await page.route('**/*', (route) => {
    const isPage = route.request().resourceType() === 'document';
    return route.fulfill(
      isPage
        ? { contentType: 'text/html', body }
        : { contentType: 'image/svg+xml', body: picture }
    );
  });
  await page.goto(`http://test${own}.test/`);
  await page.addScriptTag({ content: script });
  const devtools = await page.context().newCDPSession(page);
  // Chrome takes a picture that it can't show for a text.
  await page.evaluate(
    ([own, hasRare]) => globalThis.tests.start(own, hasRare),
    [own, Boolean(process.env.RARE)]
  );
  return { page, devtools };
}

/** Records all sessions, a few at a time. */
export async function sessionsOf(record) {
  const seeds = given
    ? [...given]
    : Array.from({ length: SESSIONS }, (_, i) => (first + i * 7919) >>> 0);
  const sessions = [];
  const work = async () => {
    for (let own; (own = seeds.shift()) !== undefined; )
      sessions.push({ own, steps: await record(own) });
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  return sessions;
}

/** What `doc.native.trial` says to sessions in JSON, each of which is one line. */
function play(sessions) {
  const dir = mkdtempSync(join(tmpdir(), 'sessions-'));
  const [program, file] = [join(dir, 'trial'), join(dir, 'sessions.txt')];
  try {
    const args = ['build', 'doc.native.trial.main', '-o', program];
    const stdio = ['ignore', 'ignore', 'inherit'];
    execFileSync(process.env.BLOOD ?? 'blood', args, { cwd: root, stdio });
    writeFileSync(file, sessions.join('\n'));
    const said = execFileSync(program, [file], {
      encoding: 'utf8',
      maxBuffer: 1 << 30,
    });
    return said
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
  } finally {
    rmSync(dir, { recursive: true });
  }
}

/** What there was before the step that went wrong, and two steps before it. */
function tell(steps, said) {
  const at = Number(/^step (\d+)/.exec(said)?.[1] ?? 1);
  const told = steps
    .slice(Math.max(0, at - 3), at + 1)
    .map(({ doc, selection, hidden, key, set, mouse, points, composed }) => {
      const did = set ? { set } : (key ?? mouse ?? composed);
      const act = did ? JSON.stringify(did) : 'the end';
      const unseen = hidden.length ? ` without ${JSON.stringify(hidden)}` : '';
      const found = mouse ? `\n    with ${JSON.stringify(points)}` : '';
      return `  ${schema.nodeFromJSON(doc)}${unseen}\n  ${JSON.stringify(selection)} then ${act}${found}`;
    });
  return `${said}\n${told.join('\n')}`;
}
/**
 * Plays all of it once more, and fails if anything is different. Chrome does odd things that we leave alone in rare places,
 * mostly beside empty components and Google's objects. That is in one or two of 24 sessions, and a new mistake in far more,
 * so a sixth of them may differ unless somebody asked for these.
 */
export function playAgain(sessions) {
  const answers = play(sessions.map(({ steps }) => JSON.stringify(steps)));
  const wrong = answers
    .map(
      (said, i) =>
        said && `SEED=${sessions[i].own}\n${tell(sessions[i].steps, said)}`
    )
    .filter(Boolean);
  if (!wrong.length) return;
  const said = `${wrong.length} of ${sessions.length} sessions:\n${wrong.join('\n\n')}`;
  if (given || wrong.length > sessions.length / 6) throw new Error(said);
  console.log(said);
}

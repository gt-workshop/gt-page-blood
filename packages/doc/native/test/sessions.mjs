// Sessions in Chrome, each with a document and a seed of its own, which our rules play once more.
import { schema } from '../../test/original.mjs';
import { native } from '../../../../tools/bloodjs/test/native.mjs';
import { STYLE } from '../../web/test/browsers.mjs';

/** A new seed for every run, unless SEED says which. TIMES runs everything more often, and RARE puts more into documents. */
const seed = Number(process.env.SEED ?? Math.floor(Math.random() * 2 ** 32));
const times = Number(process.env.TIMES ?? 1);
const [SESSIONS, AT_ONCE] = [process.env.SEED ? 1 : 24 * times, 4];
console.log(`SEED=${seed}`);

/** Our rules are those of a Mac, and Chrome has them only there. */
export const skip =
  process.platform !== 'darwin' && 'Chrome does this only on a Mac';

const OWN_STYLE = `
  .jsx-block { border: 1px solid; margin: 8px 0 } .jsx-block > .jsx-body { padding: 13px 16px } .jsx-body:empty { display: none }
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
  const seeds = Array.from(
    { length: SESSIONS },
    (_, i) => (seed + i * 7919) >>> 0
  );
  const sessions = [];
  const work = async () => {
    for (let own; (own = seeds.shift()) !== undefined; )
      sessions.push({ own, steps: await record(own) });
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  return sessions;
}

/** What there was before the step that went wrong, and two steps before it. */
function tell(steps, said) {
  const at = Number(/^step (\d+)/.exec(said)?.[1] ?? 1);
  const told = steps
    .slice(Math.max(0, at - 3), at + 1)
    .map(({ doc, selection, key, set, mouse, points }) => {
      const act = set
        ? `set ${JSON.stringify(set)}`
        : key
          ? JSON.stringify(key)
          : mouse
            ? JSON.stringify(mouse)
            : 'the end';
      const found = mouse ? `\n    with ${JSON.stringify(points)}` : '';
      return `  ${schema.nodeFromJSON(doc)}\n  ${JSON.stringify(selection)} then ${act}${found}`;
    });
  return `${said}\n${told.join('\n')}`;
}
/**
 * Plays all of it once more, and fails if anything is different. Chrome does odd things that we leave alone in rare places,
 * mostly beside empty components and Google's objects, so one session in 24 may differ unless it was asked for.
 */
export function playAgain(sessions) {
  const ask = native(
    'fn answer(question: str) -> str { doc.native.trial.play(question) }',
    ['doc.native.trial']
  );
  const answers = ask(sessions.map(({ steps }) => JSON.stringify(steps)));
  const wrong = answers
    .map(
      (said, i) =>
        said && `SEED=${sessions[i].own}\n${tell(sessions[i].steps, said)}`
    )
    .filter(Boolean);
  if (!wrong.length) return;
  const said = `${wrong.length} of ${sessions.length} sessions:\n${wrong.join('\n\n')}`;
  if (wrong.length > sessions.length / 24) throw new Error(said);
  console.log(said);
}

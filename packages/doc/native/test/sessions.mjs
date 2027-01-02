// Sessions in Chrome, each with a document and a seed of its own, which our rules play once more.
import { execFileSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after } from 'node:test';
import { setTimeout as later } from 'node:timers/promises';
import { build } from '../../../../tools/bloodjs/kept.mjs';
import {
  isGiven,
  isNew,
  seedsOr,
} from '../../../../tools/bloodjs/test/seeds.mts';
import { root } from '../../../lines/native/test/ours.mjs';
import { act, builtFor, isMac, system } from '../../../typing/test/systems.mjs';
import { schema } from '../../test/original.mjs';
import { STYLE } from '../../web/test/browsers.mjs';

const [SESSIONS, AT_ONCE] = [24, 4];
/** How long one may take. Each needs some seconds, but once in a while Chrome never answers. */
const MOST_MS = 120_000;
/**
 * Which part of the sessions that nobody has tried yet may differ. Macs have played new ones every night, so none there. On
 * other systems about one of 50 still finds a rare place. The log names it, and a new mistake is in far more.
 */
const MAY_DIFFER = isNew && !isMac ? 1 / 8 : 0;

const OWN_STYLE = `
  .jsx-block { border: 1px solid; margin: 8px 0 } .jsx-block > .jsx-body { padding: 13px 16px }
  .jsx-block > .jsx-controls { user-select: none }
  .jsx-body:empty, [data-closed] > .jsx-body { display: none }
  .jsx-inline { padding: 2px 4px } .jsx-inline > .jsx-controls { font-size: 12px }
  .ProseMirror img.google-image { display: inline-block; width: 30px; height: 20px }
  /* Our page has this for all pictures, so that one that ProseMirror hides has a line of its own. */
  .ProseMirror img.ProseMirror-separator { display: block; width: 100%; height: auto; margin: 1.3em 0 1.55em }
  .ProseMirror table { margin: 1.2em 0; font-size: 0.94em }
  .ProseMirror td { padding: 0.35em 0.65em; border: 1px solid; vertical-align: top; overflow-wrap: anywhere }
  .ProseMirror td p { margin: 0 }
  /* What text that somebody writes can take over from the one in its place. */
  .ProseMirror strong { font-weight: 630 }
  .ProseMirror :is(h1, h2, h3, h4, h5, h6) { font-weight: 550; letter-spacing: -0.03em }
  .ProseMirror a { text-decoration: underline }
  .ProseMirror :not(pre) > code { font: 0.88em/1.7 monospace; padding: 0.08em 0.25em }
  .google-insert { text-decoration: underline } .google-delete { text-decoration: line-through }
`;

/** A page that has nothing in it yet but the script. */
export async function emptyPage(browser, script, own, height) {
  const page = await browser.newPage({ viewport: { width: 700, height } });
  page.on('pageerror', (error) => console.error(`SEED=${own}`, error));
  await act(page);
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
  return { page, devtools: await page.context().newCDPSession(page) };
}
/** One with a random document, which can be one of tables. */
export async function open(browser, script, own, c, hasTables) {
  const tab = await emptyPage(browser, script, own, 200 + c.below(500));
  // RARE puts more of what is rare into documents.
  await tab.page.evaluate(
    ([own, kind]) => globalThis.tests.start(own, kind),
    [own, { hasRare: Boolean(process.env.RARE), hasTables }]
  );
  return tab;
}

/**
 * Where to keep the sessions that differ, and where there are some to play again instead of new ones. They say on which system
 * they were, and can be played on any.
 */
const { KEEP, PLAY } = process.env;
const keptSessions = () =>
  readdirSync(PLAY)
    .filter((name) => name.endsWith('.json'))
    .map((name) => JSON.parse(readFileSync(join(PLAY, name), 'utf8')));

/** Records so many sessions, a few at a time. */
export async function sessionsOf(record, often = SESSIONS) {
  if (PLAY) return keptSessions();
  const seeds = seedsOr(1, often);
  const sessions = [];
  const work = async () => {
    for (let own; (own = seeds.shift()) !== undefined; ) {
      const late = later(MOST_MS, undefined, { ref: false });
      const steps = await Promise.race([record(own), late]);
      if (!steps) throw new Error(`SEED=${own} never ended in Chrome`);
      sessions.push({ own, system, builtFor, steps });
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  return sessions;
}

const dir = mkdtempSync(join(tmpdir(), 'sessions-'));
after(() => rmSync(dir, { recursive: true }));
/** The program that plays them. It is built before the first test begins: on a small Mac, this can wait for the builds of others. */
const program = join(dir, 'trial.out');
build(
  process.env.BLOOD ?? 'blood',
  ['build', 'doc.native.trial.main', '-o', program],
  { cwd: root }
);
/** What `doc.native.trial` says to each session. */
function play(sessions) {
  const systems = new Set(sessions.map((one) => one.system));
  for (const system of systems) {
    const own = sessions.filter((one) => one.system === system);
    const file = join(dir, 'sessions.txt');
    writeFileSync(
      file,
      own.map(({ steps }) => JSON.stringify(steps)).join('\n')
    );
    const args = [file, system, own[0].builtFor];
    const options = { encoding: 'utf8', maxBuffer: 1 << 30 };
    const said = execFileSync(program, args, options).trim().split('\n');
    own.forEach((one, i) => (one.said = JSON.parse(said[i])));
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
/** Plays all of it once more. Not more sessions than these may differ, and none that somebody asked for. */
export function playAgain(sessions, mayDiffer = sessions.length * MAY_DIFFER) {
  play(sessions);
  const different = sessions.filter(({ said }) => said);
  if (KEEP) {
    mkdirSync(KEEP, { recursive: true });
    for (const one of different) {
      const text = JSON.stringify(one);
      // The same seed can have made two sessions, one of them in tables.
      const name = `${one.system}-${one.own}-${text.length}.json`;
      writeFileSync(join(KEEP, name), text);
    }
  }
  const wrong = different.map(
    ({ own, system, said, steps }) =>
      `SEED=${own} on ${system}\n${tell(steps, said)}`
  );
  if (!wrong.length) return;
  const said = `${wrong.length} of ${sessions.length} sessions:\n${wrong.join('\n\n')}`;
  if (isGiven || wrong.length > mayDiffer) throw new Error(said);
  console.log(said);
}

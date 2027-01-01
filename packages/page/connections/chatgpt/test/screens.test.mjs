// The screens of ChatGPT in both versions, used in the same way. Both have to show the same, ask OpenAI the same at the same
// times, and keep the same on the computer.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  chatGPTAccount as t,
  workspace,
} from '../../../../../apps/page/src/workspace/messages.en-US.ts';
import { pick, seed } from '../../../../chatgpt/test/random.mjs';
import { Journey } from './journey.mjs';
import { mood } from './openai.mjs';
import { mockWorld } from './world.mjs';

/** What there is to see: what went wrong, what can be pressed or not, the comments and what the app waits for. */
function* thingsIn(journey) {
  const { html, controls, cards } = journey.seen().theirs;
  for (const [, text] of html.matchAll(/role="alert"[^>]*>([^<]*)/g))
    yield text;
  for (const name of controls) yield name;
  for (const [, state, text] of html.matchAll(
    /<button[^>]* (disabled|aria-busy)="[^>]*>(.*?)<\/button>/g
  ))
    yield `${text.replace(/<[^>]*>/g, '')} (${state})`;
  if (html.includes(`<h3>${t.model}</h3><p>`)) yield 'another saved model';
  yield journey.path.at(-1);
  for (const card of cards)
    yield (
      card?.error ?? (card?.replacement === undefined ? `${card}` : 'a fix')
    );
  yield* journey.ours.timers.keys();
  if (journey.ours.orphans.length) yield 'work without its window';
}
/** Something from each state of the screens. */
const SCREENS = [
  `${workspace.connectChatGPT} (aria-busy)`,
  t.cancelLogin,
  t.another,
  workspace.done,
  `${t.settings} (aria-busy)`,
  t.save,
  `${t.save} (disabled)`,
  'Disconnect (disabled)',
  t.reload,
  `${t.reload} (disabled)`,
  'another saved model',
  'giveUp',
  'reload',
  'work without its window',
];

/** What somebody does most in each of the first rounds. See [[Journey]]. */
const KINDS = ['tries', 'writes', 'does all', 'decides', 'writes', 'does all'];

test('the same is shown, and the same happens', async (own) => {
  const directory = mkdtempSync(join(tmpdir(), 'chatgpt-'));
  own.after(() => rmSync(directory, { recursive: true }));
  let journey;
  mockWorld(own, () => journey);
  const seen = {};
  // All that can happen has to happen, or this compares nothing. This is the kind of journey that still has to show more.
  const missing = () => {
    if (!seen['chatgpt room']) return 'tries';
    if (!(seen['a fix'] > 10 && seen.Reviewing > 5)) return 'writes';
    return SCREENS.every((name) => seen[name]) ? undefined : 'decides';
  };
  let round = 0;
  for (; round < 12 || (missing() && round < 200); round += 1) {
    const kind = round < 12 ? KINDS[round % 6] : missing();
    const isCalm = kind === 'tries' || kind === 'writes';
    mood.calm = isCalm ? 30 : pick([1, 4, 16]);
    journey = new Journey(own.mock.timers, directory, kind);
    try {
      await journey.start();
      await journey.open();
      for (let i = 0; i < (kind === 'tries' ? 90 : 45); i += 1) {
        await journey.step();
        for (const one of new Set(thingsIn(journey)))
          seen[one] = (seen[one] ?? 0) + 1;
      }
    } catch (error) {
      const path = journey.path.join(', ');
      throw new Error(`seed ${seed}, round ${round}: ${path}`, {
        cause: error,
      });
    }
    await journey.end();
  }
  own.diagnostic(`${round} rounds: ${JSON.stringify(seen)}`);
  assert.equal(missing(), undefined, `seed ${seed}: ${JSON.stringify(seen)}`);
});

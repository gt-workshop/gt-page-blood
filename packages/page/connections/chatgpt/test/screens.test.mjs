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
import { mockWorld, settle } from './world.mjs';

/** What there is to see: what went wrong, the controls, the comments and what the app waits for. */
function* thingsIn(journey) {
  const { html, cards } = journey.seen().theirs;
  for (const [, text] of html.matchAll(/role="alert"[^>]*>([^<]*)/g))
    yield text;
  for (const { name, props } of journey.theirs.page.controls())
    yield props.disabled ? `${name} (off)` : name;
  for (const card of cards)
    yield (
      card?.error ?? (card?.replacement === undefined ? `${card}` : 'a fix')
    );
  yield* journey.ours.timers.keys();
}
/** Controls of each state of the screens. */
const SCREENS = [
  t.cancelLogin,
  t.another,
  workspace.done,
  t.save,
  `${t.save} (off)`,
  t.reload,
];

/** What somebody does most in each of the first rounds. See [[Journey]]. */
const KINDS = ['tries', 'writes', 'does all', 'writes', 'does all', 'writes'];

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
    return SCREENS.every((name) => seen[name]) ? undefined : 'does all';
  };
  let round = 0;
  for (; round < 12 || (missing() && round < 60); round += 1) {
    const kind = round < 12 ? KINDS[round % 6] : missing();
    mood.calm = kind === 'does all' ? pick([1, 4, 16]) : 30;
    journey = new Journey(own.mock.timers, directory, kind);
    try {
      await journey.open();
      for (let i = 0; i < (kind === 'tries' ? 90 : 45); i += 1) {
        await journey.step();
        for (const one of new Set(thingsIn(journey)))
          seen[one] = (seen[one] ?? 0) + 1;
      }
    } catch (error) {
      console.log(`seed ${seed}, round ${round}: ${journey.path.join(', ')}`);
      throw error;
    }
    journey.theirs.close();
    await settle();
  }
  own.diagnostic(`${round} rounds: ${JSON.stringify(seen)}`);
  assert.equal(missing(), undefined, `seed ${seed}: ${JSON.stringify(seen)}`);
});

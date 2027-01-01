// Passages, models, prompts and texts, compared with the original's.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { builtInChecks } from '../../../apps/page/src/editor/checks.ts';
import { writingErrors } from '../../../apps/page/src/editor/errors.ts';
import { fixEdit } from '../../../apps/page/src/editor/fixLimits.ts';
import { writingModels } from '../../../apps/page/src/library/chatgptModels.ts';
import { defaultModel } from '../../../apps/page/src/remix/chatgpt-edit.server.ts';
import {
  chatAuthErrors,
  chatErrors,
} from '../../../apps/page/src/remix/errors.ts';
import * as prompts from '../../../apps/page/src/remix/prompts.server.ts';
import { build } from '../../../tools/bloodjs/test/build.mjs';

const { checked, fast } = await build(
  `
pub fn edit(before: str, text: str, after: str, replacement: str, original: Option<str>) -> Option<chatgpt.Edit> {
    let p = chatgpt.Passage { check: "english.filler", text: text.clone(), before: before.clone(), after: after.clone(), sentence: .None }
    p.edit(chatgpt.Draft { replacement: replacement.clone(), original: original.clone() })
}
pub fn choices(models: Vec<chatgpt.Model>) -> Vec<chatgpt.Choice> { chatgpt.writing_models(models) }
pub fn automatic(models: Vec<chatgpt.Model>, family: chatgpt.Family) -> str { chatgpt.automatic_model(models, family) ?? "none" }
pub fn checks() -> Vec<(str, str)> { [(id.clone(), text.clone()) for (id, text) in chatgpt.CHECKS] }
pub fn prompts() -> Vec<str> { [chatgpt.DRAFTING.clone(), chatgpt.REVIEWING.clone()] }
pub fn text_of(t: chatgpt.Trouble) -> str { t.problem().text() }`,
  ['chatgpt']
);

const seed = Date.now();
let state = seed % 2147483647;
const below = (n) => {
  state = (state * 48271) % 2147483647;
  return state % n;
};
const pick = (list) => list[below(list.length)];

test('the instructions, the advice and the texts are the same', () => {
  assert.deepEqual(fast.prompts(), [prompts.fixes, prompts.review]);
  assert.deepEqual(
    fast.checks(),
    builtInChecks.map(({ id, description }) => [id, description])
  );
  const names = {
    SignInInterrupted: chatAuthErrors.interrupted,
    Storage:
      'GT Page couldn’t access secure storage. Unlock your computer’s keychain and try again.',
    NoFix: writingErrors.fix,
  };
  for (const key of [
    'configuration',
    'verification',
    'declined',
    'registration',
    'exchange',
    'token',
    'plan',
    'identity',
    'expired',
    'renew',
    'disconnected',
    'revoke',
  ])
    names[key[0].toUpperCase() + key.slice(1)] = chatAuthErrors[key];
  for (const key of [
    'request',
    'stopped',
    'failed',
    'response',
    'limit',
    'busy',
    'denied',
    'unsupported',
    'size',
    'connection',
    'models',
    'interrupted',
    'refused',
    'model',
  ])
    names[key[0].toUpperCase() + key.slice(1)] = chatErrors[key];
  for (const [name, text] of Object.entries(names))
    assert.equal(fast.textOf(name), text, name);
});

test('a draft makes the same edit', () => {
  const words = ['a', 'ab', 'very', 'Very', 'small', 'é', 'e\u0301', '9', '𝒜b'];
  const gaps = [' ', ' ', ' ', '', ', ', '. ', '-', '’', '😀', '\u00a0'];
  const some = (most) => {
    let text = pick(['', '', ' ', 'x']);
    for (let n = below(most); n > 0; n -= 1) text += pick(words) + pick(gaps);
    return text;
  };
  let edits = 0;
  for (let round = 0; round < 20000; round += 1) {
    const before = some(5);
    const text = some(3).trim() || 'very';
    const after = some(5);
    const source = before + text + after;
    const from = below(before.length + 1);
    const to = before.length + text.length + below(after.length + 1);
    const quote = pick([undefined, undefined, text, some(3)]);
    const original = below(3) ? source.slice(from, to) : quote;
    // Blood's texts never have half a character in them.
    if (original !== undefined && !original.isWellFormed()) continue;
    // V8 doesn't see a letter like 𝒜 at the end of a text, so the original
    // lets a quote begin or end inside of such a word. Ours doesn't.
    const left = source.slice(0, source.indexOf(original ?? text));
    if ([left, original].some((text) => text?.endsWith('𝒜'))) continue;
    const replacement = below(5) ? some(4) : '';
    const expected = fixEdit({ before, text, after }, replacement, original);
    const wanted = original !== '' && expected;
    if (wanted) edits += 1;
    const ours = wanted
      ? {
          before: 0 - wanted.from,
          after: wanted.to - text.length,
          replacement,
          result: wanted.result,
          copiesContext: wanted.copiesContext,
        }
      : undefined;
    const input = [before, text, after, replacement, original];
    const note = `seed ${seed}: ${JSON.stringify(input)}`;
    assert.deepEqual(fast.edit(...input), ours, note);
    // Offsets count bytes in a checked build.
    const other = checked.edit(...input);
    assert.equal(other?.result, ours?.result, note);
    assert.equal(other?.copiesContext, ours?.copiesContext, note);
  }
  assert.ok(edits > 3000, `${edits} edits`);
});

test('the same models can be chosen', () => {
  const families = ['astra', 'sol', 'terra', 'luna'];
  for (let round = 0; round < 5000; round += 1) {
    const models = Array.from({ length: below(9) }, (_, i) => {
      const version = pick(['6', '6.2', '6.10', '7', '007', '6.', '6.2.1']);
      const gap = pick(['-', ' ', '_']);
      const family = pick([...families, 'Sol', 'LUNA', 'sol-law', 'mini']);
      const name = pick(['gpt', 'GPT', 'o']) + gap + version + gap + family;
      const model = { id: `m${i}`, name: pick([name, ` ${name} `]) };
      if (below(2)) model.id = name.toLowerCase();
      if (!below(6)) model.default = true;
      return model;
    });
    const ours = models.map((m) => ({
      id: m.id,
      name: m.name,
      isDefault: !!m.default,
    }));
    const note = `seed ${seed}: ${JSON.stringify(models)}`;
    const expected = writingModels(models).map(({ id, family }) => [
      id,
      family,
    ]);
    for (const { choices, automatic } of [fast, checked]) {
      assert.deepEqual(
        choices(ours).map(({ model, family }) => [model.id, family]),
        expected,
        note
      );
      for (const family of families) {
        let wanted = 'none';
        try {
          wanted = defaultModel(models, family);
        } catch {
          // This account has none of that family.
        }
        assert.equal(automatic(ours, family), wanted, note);
      }
    }
  }
});

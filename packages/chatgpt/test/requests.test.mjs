// The list of models and the requests for fixes, compared with the original's: what is sent, and what comes of the answers.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { builtInChecks } from '../../../apps/page/src/editor/checks.ts';
import { fixEdit } from '../../../apps/page/src/editor/fixLimits.ts';
import {
  listModels,
  suggestFixes,
} from '../../../apps/page/src/remix/chatgpt-edit.server.ts';
import { build } from '../../../tools/bloodjs/test/build.mjs';
import { below, pick, rarely, seed } from './random.mjs';
import { ourNet, theirNet } from './servers.mjs';

const { checked, fast } = await build(
  `
pub struct Outcome { pub models: Vec<chatgpt.Model> = [], pub replies: Vec<chatgpt.Reply> = [], pub trouble: str = "" }

pub fn models(c: chatgpt.Credentials) -> Outcome needs { host.Net } {
    try { Outcome { models: c.models()? } } catch { why => Outcome { trouble: why.problem().text() } }
}
pub fn suggest(c: chatgpt.Credentials, model: str, questions: Vec<chatgpt.Question>) -> Outcome needs { host.Net } {
    try { Outcome { replies: c.suggest(model, questions)? } } catch { why => Outcome { trouble: why.problem().text() } }
}`,
  ['chatgpt', 'host']
);

const account = (accessToken) => ({
  clientId: 'oaiapp_1',
  subject: 'abc',
  idToken: 'id',
  accessToken,
  expiresAt: 0,
  scopes: [],
});
const signal = new AbortController().signal;
/** Without what is `undefined`. */
const plain = (value) => JSON.parse(JSON.stringify(value));

const codes = [
  'subscription_sharing_usage_limit_exceeded',
  'subscription_sharing_usage_unavailable',
  'subscription_sharing_invalid_user',
  'subscription_sharing_user_not_eligible',
  'subscription_sharing_unsupported_capability',
  'other',
  'SUBSCRIPTION',
  '',
  null,
  5,
];
/** What OpenAI says when something is wrong. */
const problem = () =>
  pick([
    { error: { code: pick(codes), message: 'words' } },
    { code: pick(codes) },
    { error: 'text', code: pick(codes) },
    { error: null, code: pick(codes) },
    { error: [], code: pick(codes) },
    [{ code: pick(codes) }],
    {},
    null,
    5,
  ]);
const refused = () => ({
  status: pick([400, 401, 403, 404, 408, 429, 500, 502, 503]),
  body: pick([JSON.stringify(problem()), JSON.stringify(problem()), '', '<']),
});

/** Asks both versions the same and compares all but how long they may take. */
function comparison(t) {
  let answer;
  const requests = theirNet(t, () => answer);
  const timeless = (list) => list.map(({ wait: _, ...rest }) => rest);
  return async (next, theirs, ours) => {
    answer = next;
    requests.length = 0;
    let wanted;
    try {
      wanted = { ...(await theirs()), trouble: '' };
    } catch (error) {
      wanted = { trouble: error.message };
    }
    const note = `seed ${seed}: ${JSON.stringify(requests)} ${wanted.trouble}`;
    for (const version of [fast, checked]) {
      const { asked, net } = ourNet(() => answer);
      const got = ours(version, net);
      assert.equal(got.trouble, wanted.trouble, note);
      assert.deepEqual(plain(got.models), wanted.models ?? [], note);
      assert.deepEqual(plain(got.replies), wanted.replies ?? [], note);
      assert.deepEqual(timeless(asked), timeless(requests), note);
    }
    return { ...wanted, sent: requests.length };
  };
}

test('the same models come of the same lists', async (t) => {
  const compare = comparison(t);
  let listed = 0;
  for (let round = 0; round < 1500; round += 1) {
    const one = () => ({
      slug: rarely(5, pick(['a', 'b', 'gpt-6.2-sol', 'x:y_z']), [
        undefined,
        '',
        ':a',
        'a b',
        'ü',
        5,
        'a'.repeat(128),
        'a'.repeat(129),
      ]),
      display_name: rarely(6, pick(['Beta', ' Sol ']), [undefined, ' ', 5, '']),
      visibility: rarely(6, 'list', ['hide', undefined, null]),
      is_default: pick([undefined, undefined, true, false, 1]),
    });
    const list = Array.from({ length: below(6) }, () =>
      rarely(20, one(), [null, 5, [], 'x'])
    );
    const data = { models: list, default_model: pick([undefined, 'a', 5]) };
    const body = JSON.stringify(
      rarely(20, data, [{}, [], null, 5, { models: {} }, { models: null }])
    );
    const answer = rarely(8, { status: 200, body }, [
      refused(),
      refused(),
      { status: 201, body: '' },
      { status: 200, body: '{' },
    ]);
    const token = rarely(30, 'access', ['', ' ', 'a b', 'a\n']);
    const wanted = await compare(
      answer,
      async () => ({
        models: (await listModels(token, signal)).map((model) => ({
          id: model.id,
          name: model.name,
          isDefault: !!model.default,
        })),
      }),
      (version, net) => version.models(account(token), net)
    );
    listed += wanted.models?.length ? 1 : 0;
  }
  assert.ok(listed > 500, `seed ${seed}: ${listed} lists`);
});

const words = ['very', 'Very', 'small', 'bridge', 'é', '😀', 'the', 'of', '9'];
const gaps = [' ', ' ', ' ', ' ', ', ', '. ', '-', '’', ' "', '\\ '];
function some(most) {
  let text = '';
  for (let n = below(most); n > 0; n -= 1) text += pick(words) + pick(gaps);
  return text;
}
const known = builtInChecks.map(({ id }) => id);
/** How seldom something is odd. In some rounds nearly nothing is. */
let calm = 1;
const odd = (n, usual, rare) => rarely(n * calm, usual, rare);

/** A piece of the text around a passage, mostly with all of it. */
function quote({ before, text, after }) {
  const source = before + text + after;
  const from = below(before.length + 1);
  const to = before.length + text.length + below(after.length + 1);
  const piece = source.slice(from, to);
  const edge = before.split(' ').at(-1) + text + after.split(' ')[0];
  const wanted = pick([piece, edge, edge, `${edge} ${after.split(' ')[1]}`]);
  return wanted.isWellFormed() ? wanted : text;
}
const draft = (passage) => ({
  original: pick([undefined, undefined, quote(passage), quote(passage)]),
  replacement: odd(8, pick([some(5) || 'tiny', some(5) || 'tiny', '']), [
    passage.text,
    ' ',
    'a\nb',
    'a\u0085b',
    'a\u2028b',
    'a\u00a0b',
    'a'.repeat(4000),
    'a'.repeat(4001),
  ]),
});
const fits = (passage, { original, replacement }) =>
  replacement !== (original ?? passage.text) &&
  (original === undefined || replacement) &&
  fixEdit(passage, replacement, original);

function question(isReview) {
  const passage = {
    type: odd(60, pick(known), ['custom.check', '']),
    before: odd(60, some(6), ['a'.repeat(160), 'a'.repeat(161)]),
    text: odd(60, some(4).trim() || 'very', [
      ' ',
      '',
      '😀'.repeat(2000),
      '😀'.repeat(2000) + 'a',
    ]),
    after: odd(60, some(6), ['a'.repeat(160), 'é'.repeat(161)]),
  };
  if (!isReview) return passage;
  const problems = [];
  while (!below(4)) problems.push(odd(20, pick(known), ['custom.check']));
  if (!below(200)) for (let n = 0; n < 12; n += 1) problems.push(pick(known));
  // Most drafts are good ones, because one that isn't ends the whole request.
  let one = draft(passage);
  for (let n = 0; n < 9 && !fits(passage, one); n += 1) one = draft(passage);
  const good = { original: undefined, replacement: 'tiny' };
  const review = odd(20, fits(passage, one) ? one : good, [draft(passage)]);
  return { ...passage, review: { ...review, problems } };
}

/** What a model says about these questions. */
function fixes(questions) {
  const list = questions.map((passage, id) => {
    const { review } = passage;
    const fix = {
      id: odd(60, id, [-1, 0, 9, 0.5, String(id), null, undefined]),
      decision: odd(
        30,
        review && pick(['approve', 'approve', 'revise', 'revise', 'decline']),
        ['other', undefined, null, 5]
      ),
    };
    const { original, replacement } = draft(passage);
    fix.original = original ?? odd(30, null, [undefined, '', ' ', 5]);
    fix.replacement = odd(40, replacement, [null, null, undefined, 5, {}]);
    if (review && fix.decision !== 'revise' && below(6))
      fix.original = fix.replacement = null;
    if (review && !below(8)) {
      fix.original = review.original ?? null;
      fix.replacement = review.replacement;
    }
    return odd(80, fix, [null, [], 5]);
  });
  for (let n = list.length - 1; n > 0; n -= 1) {
    const at = below(n + 1);
    [list[n], list[at]] = [list[at], list[n]];
  }
  if (!below(60)) list.pop();
  if (!below(60)) list.push(list[0]);
  return odd(60, { fixes: list }, [null, {}, { fixes: {} }, list]);
}

/** An answer that comes as events. Most of them come to an end as they should, and a `whole` one always does. */
function stream(text, { whole = false } = {}) {
  const end = () => pick(['\n', '\r\n']);
  const event = (item, lines = [JSON.stringify(item)]) =>
    lines
      .map((line) => `data:${pick(['', ' ', '  '])}${line}${end()}`)
      .join('') + end();
  const noise = () =>
    pick([
      ': heartbeat\n\n',
      '\r\n',
      'event: x\nid: 1\n\n',
      'data: [DONE]\n\n',
      'data:\n\n',
      event({ type: 'response.created', response: {} }),
      event({ type: 'response.output_text.delta', delta: 5 }),
      event(null, ['{"type":', '"response.other"}']),
      event({ type: 5 }),
    ]);
  let out = '';
  const letters = [...text];
  while (letters.length) {
    const delta = letters.splice(0, 1 + below(40)).join('');
    out += event({ type: 'response.output_text.delta', delta });
    if (!below(4)) out += noise();
  }
  const done = event({ type: 'response.completed' });
  if (whole) return out + done;
  return (
    out +
    odd(8, done, [
      '',
      done.trimEnd(),
      event({ type: 'response.incomplete' }),
      event({ type: 'response.refusal.done' }),
      event({ type: 'response.failed', response: problem() }),
      event({ type: 'error', ...problem() }),
      event(null, ['{']),
      event(null, ['[]']),
      event(null, ['5']),
      done + event(null, ['{']),
    ])
  );
}

/** The bytes of a text in pieces of any length. */
function pieces(text) {
  const bytes = new TextEncoder().encode(text);
  const out = [];
  for (let at = 0; at < bytes.length; ) {
    const next = at + 1 + below(200);
    out.push(bytes.slice(at, next));
    at = next;
  }
  return out;
}

/** A result of the original in the shape of ours. Like the original, it only keeps a review that clearly declines. */
function reply({ approved, declined, original, replacement }, { review }) {
  const edit = { replacement, ...(original !== undefined && { original }) };
  if (approved) return { $: 'Approved', draft: edit };
  if (replacement !== null) return { $: 'Change', draft: edit };
  return { $: 'Nothing', isDecided: !review || !!declined };
}

/** What both versions make of these questions. */
const suggestions = (token, model, questions) => [
  async () => {
    const issues = questions.map((question, id) => ({ id, ...question }));
    const results = await suggestFixes(token, model, issues, signal);
    return { replies: results.map((one, id) => reply(one, questions[id])) };
  },
  (version, net) =>
    version.suggest(
      account(token),
      model,
      questions.map(({ type, before, text, after, review }) => ({
        passage: { check: type, before, text, after },
        review: review && {
          draft: {
            replacement: review.replacement,
            original: review.original,
          },
          problems: review.problems,
        },
      })),
      net
    ),
];

test('only a clear decision ends a question for good', async (t) => {
  const compare = comparison(t);
  const passage = {
    type: 'english.weakVerbUse',
    before: 'We ',
    text: 'made',
    after: ' a decision.',
  };
  const review = {
    original: 'made a decision',
    replacement: 'decided',
    problems: [],
  };
  const none = { original: null, replacement: null };
  const draft = { original: review.original, replacement: review.replacement };
  const cases = [
    [passage, none, { isDecided: true }],
    [passage, { ...none, replacement: 'made' }, { isDecided: true }],
    [{ review }, { decision: 'decline', ...none }, { isDecided: true }],
    [{ review }, { decision: 'decline', ...draft }, { isDecided: false }],
    [{ review }, { decision: 'approve', ...draft }, { isDecided: false }],
    [{ review }, { decision: 'revise', ...draft }, { isDecided: false }],
    [{ review }, { decision: 'revise', ...none }, { isDecided: false }],
  ];
  for (const [question, said, { isDecided }] of cases) {
    const body = stream(JSON.stringify({ fixes: [{ id: 0, ...said }] }), {
      whole: true,
    });
    const questions = [{ ...passage, ...question }];
    const { replies } = await compare(
      { status: 200, body, pieces: pieces(body) },
      ...suggestions('access', 'gpt-6.2-sol', questions)
    );
    const note = `seed ${seed}: ${JSON.stringify(said)}`;
    assert.deepEqual(replies, [{ $: 'Nothing', isDecided }], note);
  }
});

test('the same fixes come of the same answers', async (t) => {
  const compare = comparison(t);
  const seen = { Approved: 0, Change: 0, Nothing: 0, trouble: 0, sent: 0 };
  for (let round = 0; round < 3000; round += 1) {
    calm = pick([1, 8, 64]);
    const isReview = !!below(2);
    const length = odd(40, 1 + below(8), [0, 9]);
    const questions = Array.from({ length }, () =>
      question(odd(200, isReview, [!isReview]))
    );
    const text = odd(60, JSON.stringify(fixes(questions)), ['{', '', 'words']);
    const body = stream(text);
    const answer = odd(20, { status: 200, body, pieces: pieces(body) }, [
      refused(),
    ]);
    const model = odd(40, pick(['gpt-6.2-sol', '.a:b_c-1']), ['', ' ', ':a']);
    const token = odd(60, 'access', ['', 'a b']);
    const wanted = await compare(
      answer,
      ...suggestions(token, model, questions)
    );
    seen.sent += wanted.sent;
    seen.trouble += wanted.trouble ? 1 : 0;
    for (const { $ } of wanted.replies ?? []) seen[$] += 1;
  }
  const note = `seed ${seed}: ${JSON.stringify(seen)}`;
  assert.ok(
    Object.values(seen).every((count) => count > 300),
    note
  );
  assert.ok(seen.trouble < 2100, note);
});

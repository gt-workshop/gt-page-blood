// A made-up OpenAI for both versions. It says the same to both, in the order in which they ask, and keeps what they ask.
// An answer that a model writes has to wait until the test gives it. New tokens and a list of models sometimes do.
import { generateKeyPairSync, sign } from 'node:crypto';
import { someDraft } from '../../../../chatgpt/test/documents.mjs';
import { below, pick, rarely } from '../../../../chatgpt/test/random.mjs';

const { publicKey, privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
});
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1' };

export const CLIENT = 'oaiapp_example-1';
const SCOPE =
  'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct';

/** How seldom something goes wrong. */
export const mood = { calm: 1 };
const odd = (n, usual, rare) => rarely(n * mood.calm, usual, rare);

const good = (value) => ({ status: 200, body: JSON.stringify(value) });
const bad = (status, value = { error: { message: 'private-detail' } }) => ({
  status,
  body: JSON.stringify(value),
});
/** Nobody is there, or the answer takes too long. */
const NOBODY = { why: { $: 'Unreachable', detail: 'private-network' } };
export const LATE = { why: 'Late' };

const part = (value) =>
  Buffer.from(JSON.stringify(value)).toString('base64url');
function idToken(claims) {
  const now = Math.floor(Date.now() / 1000);
  const text = `${part({ alg: 'RS256', kid: 'k1' })}.${part({
    iss: 'https://auth.openai.com',
    aud: CLIENT,
    iat: now,
    exp: now + 3600,
    ...claims,
  })}`;
  const signature = sign('RSA-SHA256', Buffer.from(text), privateKey);
  return `${text}.${signature.toString('base64url')}`;
}

let tokens = 0;
const newTokens = () => ({
  token_type: 'Bearer',
  access_token: `access-${(tokens += 1)}`,
  refresh_token: `refresh-${tokens}`,
  expires_in: odd(4, 3600, [70, 50, 7200]),
});
/** Who signed in last. */
let person;
/** What comes of a sign-in whose page had this `nonce`. */
function signedIn(nonce) {
  const sub = odd(6, 'abc', ['def']);
  person = { sub, email: odd(6, `${sub}@example.com`, [undefined]) };
  const all = {
    ...newTokens(),
    scope: odd(8, SCOPE, ['openid']),
    id_token: idToken({ ...person, nonce: odd(12, nonce, ['x']) }),
  };
  return odd(8, good(all), [bad(400), bad(500), NOBODY]);
}
function renewed() {
  const all = { ...newTokens(), scope: odd(8, undefined, [SCOPE, 'openid']) };
  if (!below(4)) delete all.refresh_token;
  // Ours shows an address that has changed at once, and the original when its
  // page asks again. So it stays the same here.
  if (!below(4))
    all.id_token = idToken(odd(8, person, [{ ...person, sub: 'someone' }]));
  return odd(4, good(all), [
    bad(400, { error: 'invalid_grant' }),
    bad(401, { error: { code: 'refresh_token_expired' } }),
    bad(500),
    NOBODY,
  ]);
}

const model = (slug, display_name, more) => ({
  slug,
  display_name,
  visibility: 'list',
  ...more,
});
const catalogs = [
  [
    model('gpt-6.3-astra', 'GPT-6.3-Astra', { is_default: true }),
    model('gpt-6.1-sol', 'GPT-6.1-Sol'),
    model('gpt-6.2-sol', 'GPT-6.2-Sol'),
    model('gpt-6-luna', 'GPT-6-Luna'),
  ],
  [
    model('gpt-6.3-sol', 'GPT-6.3-Sol', { is_default: true }),
    model('gpt-6-luna', 'GPT-6-Luna'),
    model('gpt-6-terra', 'GPT-6-Terra', { visibility: 'hide' }),
  ],
  [model('other', 'Other'), model('one-more', 'One more')],
];
const models = () =>
  odd(8, good({ models: odd(4, catalogs[0], [...catalogs.slice(1), []]) }), [
    bad(401),
    bad(429),
    bad(500),
    good({}),
    NOBODY,
  ]);

const event = (value) => `data: ${JSON.stringify(value)}\n\n`;
/** What a model writes to the passages in a request. */
function written(request) {
  const passages = JSON.parse(JSON.parse(request.body).input[0].content);
  const fixes = passages.map(({ id, review, ...passage }) => {
    const nothing = { original: null, replacement: null };
    const { replacement, original = null } = someDraft(passage);
    const draft = { original, replacement };
    if (!review) return { id, ...(below(4) ? draft : nothing) };
    const decision = pick([
      'approve',
      'approve',
      'approve',
      'revise',
      'decline',
    ]);
    return { id, decision, ...(decision === 'revise' ? draft : nothing) };
  });
  const delta = odd(20, JSON.stringify({ fixes }), ['{', '{"fixes":[]}']);
  const body =
    event({ type: 'response.output_text.delta', delta }) +
    event({ type: odd(20, 'response.completed', ['response.incomplete']) });
  return { status: 200, body };
}
/** What the test gives to a request that waits. While a model `isLost`, it never answers. */
export function replyTo(request, isLost) {
  if (request.url.endsWith('/models')) return models();
  if (request.url.endsWith('/token')) return renewed();
  // Only an answer like these ends it at once.
  if (isRevoke(request)) return bad(pick([200, 400]));
  if (isLost) return bad(500);
  const problems = [400, 401, 403, 429, 500, 503].map((status) => bad(status));
  return odd(8, written(request), [...problems, NOBODY]);
}

const headersOf = (headers) =>
  Object.fromEntries(
    [...headers].map(([name, value]) => [name.toLowerCase(), value]).sort()
  );

export const isRevoke = ({ url }) => url.endsWith('/revoke');

export class OpenAI {
  asked = { theirs: [], ours: [] };
  /** The requests of the original that wait for an answer. */
  waiting = [];
  /** Which requests have to wait now. */
  holds = ['/responses'];
  #replies = [];
  /** What the test gives to the next request of ours, which has waited for it. */
  given;
  /** How long the last one may take, in milliseconds. */
  patience = 0;

  /** `opened` has the pages that the browser was sent to. */
  constructor(opened) {
    this.opened = opened;
  }
  /** `isLast` says that it may keep somebody waiting who signs out. */
  newStep(isLast) {
    this.asked.theirs.length = this.asked.ours.length = 0;
    this.#replies.length = 0;
    this.holds = ['/responses'];
    if (!below(4)) this.holds.push('/models');
    if (!below(3)) this.holds.push('/token');
    if (isLast && below(2)) this.holds.push('/revoke');
  }
  isHeld = ({ url, body }) =>
    !body.includes('grant_type=authorization_code') &&
    this.holds.some((end) => url.endsWith(end));
  #reply(who, request) {
    const { url, body } = request;
    if (url.endsWith('/jwks.json')) return good({ keys: [jwk] });
    const at = this.asked[who].push(request) - 1;
    if (this.isHeld(request)) return undefined;
    return (this.#replies[at] ??= this.#made(url, body));
  }
  #made(url, body) {
    if (url.endsWith('/models')) return models();
    if (isRevoke({ url }))
      return odd(3, bad(200), [bad(400), bad(503), NOBODY]);
    if (body.includes('grant_type=refresh_token')) return renewed();
    return signedIn(new URL(this.opened.at(-1)).searchParams.get('nonce'));
  }

  /** The network of ours. `fail` says why there is no answer. */
  netFor(fail) {
    const send = (request) => {
      const { url, method, body } = request;
      const given = this.given;
      this.given = undefined;
      const reply =
        given ??
        this.#reply('ours', {
          url,
          method: method.toUpperCase(),
          headers: headersOf(request.headers),
          body,
        }) ??
        // Nobody hears of this one. It only has to keep ours from asking again.
        bad(isRevoke(request) ? 400 : 500);
      this.patience = request.waitMs;
      if (reply.why) fail(reply.why);
      const { status, body: text } = reply;
      return { status, headers: [], body: text, isUtf8: true, hasMark: false };
    };
    return { send, sendUntil: send };
  }
  /** `fetch` for the original. */
  fetch = async (url, options) => {
    const request = new Request(url, options);
    const headers = new Headers(request.headers);
    // What Node sends for a request that no cache should answer.
    if (request.cache === 'no-store') {
      headers.set('pragma', 'no-cache');
      headers.set('cache-control', 'no-cache');
    }
    const body = await request.text();
    const asked = {
      url: request.url,
      method: request.method,
      headers: headersOf(headers),
      body,
    };
    const reply =
      this.#reply('theirs', asked) ?? (await this.#wait(asked, options.signal));
    if (reply.why) throw new TypeError('fetch failed');
    return new Response(reply.body, { status: reply.status });
  };
  #wait(request, signal) {
    return new Promise((resolve, reject) => {
      const one = { request, resolve };
      this.waiting.push(one);
      signal.addEventListener('abort', () => {
        this.waiting = this.waiting.filter((other) => other !== one);
        reject(signal.reason);
      });
    });
  }
}

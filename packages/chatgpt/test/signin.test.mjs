// Signing in, compared with the original and with `jose`: the same pages, requests, accounts and texts.
import assert from 'node:assert/strict';
import {
  createPublicKey,
  generateKeyPairSync,
  sign,
  verify,
} from 'node:crypto';
import { test } from 'node:test';
import {
  ChatGPTRefreshError,
  finishLogin,
  prepareLogin,
  refreshLogin,
  revokeLogin,
  validCredentials,
} from '../../../apps/page/src/remix/chatgpt-auth.server.ts';
import { build } from '../../../tools/bloodjs/test/build.mjs';
import { below, pick, rarely, seed } from './random.mjs';

const { fast } = await build(
  `
pub struct Outcome { pub account: Option<chatgpt.Credentials>, pub trouble: str, pub is_over: bool = false }

pub fn prepare(host: str, client: Option<str>, subject: Option<str>, asks_again: bool) -> chatgpt.Attempt needs { std.sys.Clock, std.sys.Random } fails { chatgpt.Trouble } {
    chatgpt.Attempt.new(chatgpt.Before { host: host.clone(), client: client.clone(), subject: subject.clone(), asks_again })?
}
pub fn finish(a: chatgpt.Attempt, query: str) -> Outcome needs { host.Net, chatgpt.Signatures, std.sys.Clock } {
    try { Outcome { account: .Some(a.finish(a.read(query)?)?), trouble: "" } } catch { why => Outcome { account: .None, trouble: why.problem().text() } }
}
pub fn renew(c: chatgpt.Credentials) -> Outcome needs { host.Net, chatgpt.Signatures, std.sys.Clock } {
    try { Outcome { account: .Some(c.renew()?), trouble: "" } } catch { chatgpt.NotRenewed { why, is_over } => Outcome { account: .None, trouble: why.problem().text(), is_over } }
}
pub fn revoke(c: chatgpt.Credentials) -> bool needs { host.Net, std.sys.Clock } { c.revoke() }
pub fn is_sound(text: str) -> bool { if json.try_decode<chatgpt.Credentials>(text) is .Some(c) { c.is_sound() } else { false } }
pub fn save(c: chatgpt.Credentials) -> str { json.encode(c) }`,
  ['chatgpt', 'host', 'json'],
  { onlyFast: true }
);

const client = 'oaiapp_example-1';
const callback = 'http://127.0.0.1:9465/auth/callback';
const allowed =
  'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct';

const pair = (bits) => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', {
    modulusLength: bits,
  });
  return { jwk: publicKey.export({ format: 'jwk' }), privateKey };
};
const good = pair(2048);
const other = pair(2048);
const small = pair(1024);

const clockAt = (now) => ({
  now: () => 0,
  wall: () => ({ ns: now * 1e6 }),
  sleep() {},
});

/** Ours asks this server, which answers what `reply` says. */
function services(reply, now) {
  const asked = [];
  return {
    asked,
    net: {
      send: (request) => {
        asked.push({
          url: request.url,
          method: request.method.toUpperCase(),
          headers: Object.fromEntries(
            request.headers.map(([name, value]) => [name.toLowerCase(), value])
          ),
          body: request.body,
          redirect: request.redirects === 'Refuse' ? 'error' : 'follow',
          wait: request.waitMs,
        });
        const { status, body } = reply(request.url, request.body);
        return { status, headers: [], body };
      },
    },
    signatures: {
      isSigned({ modulus, exponent }, message, signature) {
        const part = (bytes) => Buffer.from(bytes).toString('base64url');
        const key = { kty: 'RSA', n: part(modulus), e: part(exponent) };
        return verify(
          'RSA-SHA256',
          Uint8Array.from(message),
          createPublicKey({ key, format: 'jwk' }),
          Uint8Array.from(signature)
        );
      },
    },
    clock: clockAt(now),
  };
}

/** The original asks the same server. */
function original(t, reply) {
  const asked = [];
  let wait;
  t.mock.method(AbortSignal, 'timeout', (ms) => {
    wait = ms;
    return new AbortController().signal;
  });
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const request = new Request(url, options);
    const headers = Object.fromEntries(request.headers);
    // `jose` says its name and refuses a redirect by not following it.
    delete headers['user-agent'];
    asked.push({
      url: request.url,
      method: request.method,
      headers,
      body: await request.text(),
      redirect: request.redirect === 'manual' ? 'error' : request.redirect,
      wait,
    });
    const { status, body } = reply(request.url, asked.at(-1).body);
    return new Response(body, { status });
  });
  return asked;
}

const random = (...texts) => ({
  bytes(n) {
    const bytes = Buffer.from(texts.shift(), 'base64url');
    assert.equal(bytes.length, Number(n));
    return Uint8Array.from(bytes);
  },
});

/** The same sign-in in both versions. */
function attempts(now, known) {
  const theirs = prepareLogin({
    redirectUri: callback,
    hostId: 'urn:uuid:3f4c',
    ...known,
  });
  const ours = fast.prepare(
    'urn:uuid:3f4c',
    known.clientId,
    known.subject,
    !!known.reconsent,
    clockAt(now),
    random(theirs.state, theirs.nonce, theirs.verifier)
  );
  return { theirs, ours };
}

test('the same page opens', (t) => {
  const now = Date.now();
  t.mock.timers.enable({ apis: ['Date'], now });
  for (const known of [
    {},
    { reconsent: true },
    { clientId: client },
    { clientId: client, subject: 'abc', reconsent: true },
  ]) {
    const { theirs, ours } = attempts(now, known);
    assert.equal(ours.url, theirs.url);
    assert.equal(ours.until, theirs.expiresAt);
  }
});

const text = (value) =>
  Buffer.from(
    typeof value === 'string' || Buffer.isBuffer(value)
      ? value
      : JSON.stringify(value)
  ).toString('base64url');

/** How seldom something is odd. In some rounds nearly nothing is. */
let calm = 1;
const odd = (n, usual, rare) => rarely(n * calm, usual, rare);

/** A token that is nearly right, or quite. */
function idToken(now, nonce) {
  const s = now / 1000;
  const second = Math.floor(s);
  const header = {
    alg: odd(25, 'RS256', ['RS384', 'PS256', 'HS256', 'none', '', 5]),
    kid: odd(3, 'k1', [undefined, 'k2', '', null, 5]),
    typ: 'JWT',
    crit: odd(20, undefined, [
      ['b64'],
      ['b64', 'b64'],
      ['exp'],
      ['b64', 'exp'],
      [],
      [5],
      'b64',
      null,
    ]),
    b64: odd(4, undefined, [true, true, false, 'true', null]),
  };
  const claims = {
    iss: odd(30, 'https://auth.openai.com', [undefined, 'https://a.b', 5]),
    aud: odd(6, client, [
      [client],
      [client, client],
      [client, 'other'],
      [client, 5],
      ['other'],
      [],
      'other',
      undefined,
      5,
      null,
    ]),
    azp: odd(4, undefined, [client, client, client, 'other', null, 5]),
    sub: odd(20, 'abc', ['other', 'a b', '', undefined, null, 5]),
    email: odd(5, 'a@example.com', [undefined, null, 5, 'ü b', '']),
    nonce: odd(20, nonce, ['x', undefined, null, 5]),
    iat: odd(8, second, [
      s + 5,
      s + 5.001,
      second + 4,
      second + 6,
      undefined,
      null,
      String(second),
    ]),
    exp: odd(8, second + 3600, [
      second - 4,
      second - 5,
      second - 6,
      undefined,
      null,
      String(second + 9),
    ]),
    nbf: odd(8, undefined, [
      second,
      second + 5,
      second + 5.5,
      second + 6,
      null,
      'x',
    ]),
  };
  const invalid = Buffer.from('{"a":"\xff"}', 'latin1');
  const first = text(odd(40, header, [[header], 'x', '', invalid, 'null']));
  const payload = text(odd(40, claims, [[claims], 'x', '', invalid, '5']));
  const message = `${first}.${payload}`;
  const by = odd(30, good, [other, small]);
  let token = `${message}.${sign('RSA-SHA256', Buffer.from(message), by.privateKey).toString('base64url')}`;
  const at = below(token.length);
  token = odd(12, token, [
    token + '.x',
    token.slice(0, token.lastIndexOf('.')),
    token.slice(0, -1),
    token + 'A',
    token + '!',
    message + '.',
    token.slice(0, at) + pick(['A', '_', '+', '*']) + token.slice(at + 1),
    token.slice(0, at) + token.slice(at + 1),
  ]);
  return token;
}

/** OpenAI's keys, or what a broken server gives. */
function keySet() {
  const key = (from, kid) => {
    const key = {
      ...from.jwk,
      kid,
      alg: odd(12, pick([undefined, 'RS256']), ['RS384', null, 'PS256']),
      use: odd(12, pick([undefined, 'sig']), ['enc', null, '']),
      key_ops: odd(6, undefined, [
        ['verify'],
        ['verify'],
        ['verify', 'encrypt'],
        ['sign'],
        [],
        'verify',
        null,
      ]),
      ext: odd(10, undefined, [true, false, 'true', null]),
      kty: odd(40, 'RSA', ['EC', undefined]),
    };
    if (!below(40)) key.d = 'AQAB';
    return key;
  };
  const keys = [
    key(odd(15, good, [other, small]), pick(['k1', 'k1', undefined])),
  ];
  if (!below(3)) keys.push(key(other, odd(4, 'k2', ['k1', undefined])));
  if (!below(30)) keys.push(pick([5, null, 'x', []]));
  const body = JSON.stringify(
    odd(40, { keys }, [{}, { keys: {} }, keys, null, { keys: [] }])
  );
  return {
    status: odd(40, 200, [201, 304, 404, 500]),
    body: odd(50, body, ['', 'x']),
  };
}

/** What comes back from the address for tokens. */
function tokens(now, nonce) {
  const one = (usual, rare) => odd(8, usual, rare);
  if (!below(4 * calm))
    return {
      status: pick([400, 401, 429, 500, 503, 201]),
      body: pick([
        'x',
        '{}',
        '[]',
        ...[
          'invalid_grant',
          'refresh_token_reused',
          'token_expired',
          'rate_limited',
          { code: 'refresh_token_expired' },
          { code: 'other' },
          { code: 5 },
          { message: 'invalid_grant' },
          null,
          5,
        ].map((error) => JSON.stringify({ error })),
      ]),
    };
  return {
    status: 200,
    body: odd(
      40,
      JSON.stringify({
        token_type: one('Bearer', ['bearer', 'BEARER', 'mac', undefined, 5]),
        access_token: one('access', ['', 'a b', undefined, null, 5]),
        refresh_token: one('next', [undefined, '', 'a\tb', null, 5]),
        expires_in: one(3600, [0, -1, 1.5, '3600', 2 ** 53, 1e300, undefined]),
        scope: one(allowed, [
          ' resource.invoke\n chatgpt.tokens.use.direct ',
          'openid',
          'resource.invoke',
          '',
          undefined,
          null,
          5,
        ]),
        id_token: odd(4, idToken(now, nonce), [undefined, null, '', 5]),
      }),
      ['x', '[]', 'null', '5', '']
    ),
  };
}

/** Without what is `undefined`. */
const plain = (value) => value && JSON.parse(JSON.stringify(value));

/** What the original makes of something, in the shape of ours. */
async function outcome(work) {
  try {
    return { account: await work, trouble: '', isOver: false };
  } catch (error) {
    const isOver = error instanceof ChatGPTRefreshError;
    return { trouble: error.message, isOver };
  }
}

test('the same accounts come of the same answers', async (t) => {
  let now = Date.now();
  t.mock.timers.enable({ apis: ['Date'], now });
  // `jose` keeps the keys for ten minutes.
  const pass = () => t.mock.timers.setTime((now += 700_000 + below(1000)));
  let replies;
  const reply = (url) => replies[url.endsWith('jwks.json') ? 'keys' : 'tokens'];
  const requests = original(t, reply);
  const compare = (wanted, work) => {
    const note = `seed ${seed}: ${JSON.stringify(replies)}`;
    const { asked, net, signatures, clock } = services(reply, now);
    const got = work(net, clock, signatures);
    assert.equal(got.trouble, wanted.trouble, note);
    assert.equal(got.isOver, wanted.isOver, note);
    assert.deepEqual(plain(got.account), plain(wanted.account), note);
    // Ours may refuse a header before it asks for the keys.
    const most = wanted.account ? requests.length : asked.length;
    assert.deepEqual(asked, requests.slice(0, most), note);
  };
  const seen = { in: 0, renewed: 0, over: 0 };
  for (let round = 0; round < 1500; round += 1) {
    calm = pick([1, 4, 16]);
    pass();
    const known = pick([
      {},
      { clientId: client },
      { clientId: client, subject: 'abc' },
    ]);
    const { theirs, ours } = attempts(now, known);
    replies = { tokens: tokens(now, theirs.nonce), keys: keySet() };
    const query = new URLSearchParams({
      code: 'the/code+',
      state: theirs.state,
    });
    if (!known.clientId || below(2)) query.set('client_id', client);
    if (!below(20))
      query.set(
        pick(['iss', 'error', 'code', 'client_id', 'state']),
        pick(['x', '', 'access_denied', 'https://auth.openai.com'])
      );
    if (!below(40))
      query.append(pick(['iss', 'code', 'client_id', 'state']), 'x');
    requests.length = 0;
    const wanted = await outcome(finishLogin(theirs, query));
    compare(wanted, (...given) => fast.finish(ours, `?${query}`, ...given));

    if (!wanted.account) continue;
    const { account } = wanted;
    if (!below(20)) delete account.refreshToken;
    pass();
    replies = { tokens: tokens(now, 'x'), keys: keySet() };
    requests.length = 0;
    const renewed = await outcome(refreshLogin(account));
    compare(renewed, (...given) => fast.renew(account, ...given));
    seen.in += 1;
    seen.renewed += renewed.account ? 1 : 0;
    seen.over += renewed.isOver ? 1 : 0;
  }
  assert.ok(
    seen.in > 300 && seen.renewed > 120 && seen.over > 5,
    `seed ${seed}: ${JSON.stringify(seen)}`
  );
});

const account = {
  clientId: client,
  subject: 'abc',
  email: 'a@example.com',
  idToken: 'a.b.c',
  accessToken: 'access',
  refreshToken: 'refresh',
  expiresAt: 1_700_000_000_000,
  scopes: allowed.split(' '),
};

test('a session ends in the same way', async (t) => {
  const lists = [[200], [400], [503, 200], [503, 404], [500, 502, 503]];
  const answers = new Map();
  const reply = (_, body) => {
    const name = new URLSearchParams(body).get('token');
    const list = answers.get(name);
    return { status: list.shift(), body: '' };
  };
  const requests = original(t, reply);
  await Promise.all(
    lists.map(async (list, i) => {
      const one = { ...account, refreshToken: `refresh${i}` };
      answers.set(one.refreshToken, [...list]);
      const wanted = await revokeLogin(one);
      const mine = requests.filter((r) => r.body.includes(one.refreshToken));
      answers.set(one.refreshToken, [...list]);
      const { asked, net, clock } = services(reply, 0);
      const pauses = [];
      clock.sleep = ({ ns }) => pauses.push(Number(ns) / 1e6);
      assert.equal(fast.revoke(one, net, clock), wanted);
      assert.deepEqual(asked, mine);
      assert.deepEqual(pauses, [300, 900].slice(0, list.length - 1));
    })
  );
  const { asked, net, clock } = services(reply, 0);
  const without = { ...account, refreshToken: undefined };
  assert.equal(fast.revoke(without, net, clock), await revokeLogin(without));
  assert.equal(asked.length, 0);
});

test('the same saved accounts are sound', () => {
  assert.deepEqual(JSON.parse(fast.save(account)), account);
  const values = [undefined, '', 'a b', 'x', 5, 1.5, 2 ** 53, true, {}, []];
  const scopes = [['openid'], [...account.scopes, 'a b'], [5], 'x'];
  let sound = 0;
  for (let round = 0; round < 3000; round += 1) {
    const saved = { ...account };
    if (below(3)) saved[pick(Object.keys(saved))] = pick(values);
    if (!below(5)) saved.scopes = pick(scopes);
    if (!below(5)) saved.clientId = pick(['oaiapp_', 'oaiapp_ü', 'x_oaiapp_1']);
    const wanted = validCredentials(JSON.parse(JSON.stringify(saved)));
    const note = `seed ${seed}: ${JSON.stringify(saved)}`;
    assert.equal(fast.isSound(JSON.stringify(saved)), wanted, note);
    sound += wanted ? 1 : 0;
  }
  assert.ok(sound > 500, `${sound} sound`);
});

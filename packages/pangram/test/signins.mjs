// The server that signs people in, and GT Page's website, as the tests make them up.
import metadata from '../../../apps/page/public/oauth/client.json' with { type: 'json' };
import {
  callbackUri,
  issuer,
  metadataUri,
  resource,
} from '../../../apps/desktop/src/pangramAuth.ts';
import { reply } from './servers.mjs';
import { below, maybe, mood, odd, pick } from './texts.mjs';

const WRONG = [undefined, null, 5, '', 'https://other.test/'];
const wrong = (right, more = []) =>
  odd(60, right, [...WRONG, `${right}/`, ...more]);
const JSON_TYPES = [
  'application/json',
  'application/json; charset=utf-8',
  ' Application/JSON ;x',
];

/** What each address answers. Mostly it is right. */
const ANSWERS = {
  [new URL(resource).origin + '/.well-known/oauth-protected-resource']: () =>
    about({
      resource: wrong(resource),
      authorization_servers: odd(
        40,
        pick([[issuer], ['https://other.test', issuer]]),
        [[], issuer, [`${issuer}/`], { 0: issuer }, null, [[issuer]]]
      ),
      bearer_methods_supported: ['header'],
    }),
  [issuer + '/.well-known/oauth-authorization-server']: () =>
    about({
      issuer: wrong(issuer),
      authorization_endpoint: wrong(issuer + '/oauth2/authorize'),
      token_endpoint: wrong(issuer + '/oauth2/token'),
      revocation_endpoint: wrong(issuer + '/oauth2/revoke'),
      registration_endpoint: odd(10, issuer + '/oauth2/register', WRONG),
      code_challenge_methods_supported: odd(
        40,
        pick([['S256'], ['plain', 'S256']]),
        [['plain'], ['s256'], 'S256', [], null, undefined]
      ),
      client_id_metadata_document_supported: pick([
        true,
        true,
        true,
        undefined,
        false,
        null,
        'true',
        1,
      ]),
    }),
  [metadataUri]: description,
  [issuer + '/oauth2/register']: () =>
    about(
      {
        client_id: odd(20, `client_${pick(['a', 'b-_9', 'x'.repeat(128)])}`, [
          metadataUri,
          'client_',
          'client_ü',
          'client_a\n',
          `client_${'x'.repeat(129)}`,
          'x',
          5,
          undefined,
        ]),
        client_secret: odd(20, undefined, [null, '', false, 0, 'secret', {}]),
        token_endpoint_auth_method: odd(20, pick(['none', undefined]), [
          'client_secret_post',
          null,
          '',
          'None',
        ]),
        redirect_uris: odd(20, pick([[callbackUri], undefined]), [
          [],
          null,
          callbackUri,
          [callbackUri, callbackUri],
          ['https://other.test/'],
          [`${callbackUri}/`],
        ]),
      },
      [200, 201]
    ),
  [issuer + '/oauth2/token']: tokens,
  [issuer + '/oauth2/revoke']: () =>
    odd(4, reply(200, Buffer.alloc(0), undefined), [
      reply(204),
      reply(400, { error: 'x' }),
      reply(503, 'x'),
      undefined,
    ]),
};

/** What an address answers to this request, or nothing when nobody is there. */
export const signinReply = (url, body) =>
  ANSWERS[url]?.(new URLSearchParams(body));

/** An object, or what a broken server gives. */
function about(value, statuses = [200]) {
  const text = odd(80, value, [
    [value],
    null,
    5,
    'x',
    Buffer.from('x'),
    Buffer.from(''),
    Buffer.from('{"a":"\xff"}', 'latin1'),
  ]);
  return odd(
    80,
    reply(
      odd(80, pick(statuses), [202, 204, 400, 404, 500]),
      text,
      pick([undefined, ...JSON_TYPES])
    ),
    [undefined]
  );
}

/** The website's description of GT Page, or that of another version. */
function description() {
  const entries = Object.entries(metadata);
  if (maybe(3)) entries.reverse();
  if (maybe(8)) entries.splice(below(entries.length), 1);
  const text = JSON.stringify(Object.fromEntries(entries));
  const changed = [
    { ...metadata, client_id: 'https://other.test/' },
    {
      ...metadata,
      redirect_uris: [...metadata.redirect_uris, 'https://other.test/'],
    },
    { ...metadata, redirect_uris: [] },
    { ...metadata, redirect_uris: { 0: callbackUri } },
    { ...metadata, grant_types: metadata.grant_types.toReversed() },
    { ...metadata, contacts: [] },
    { ...metadata, scope: null },
    [metadata],
    Buffer.from(text.replace('{', '{"__proto__":{},')),
    // The last one of two counts.
    Buffer.from(text.replace('{', '{"scope":"x",')),
    Buffer.from(text.replace(/\}$/, ',"scope":"x"}')),
    Buffer.from('<!doctype html>'),
  ];
  const made = reply(
    odd(12, 200, [201, 204, 404, 500]),
    odd(4, Buffer.from(text), changed),
    odd(12, pick(JSON_TYPES), ['text/html', undefined, 'application/ld+json'])
  );
  return odd(12, made, [undefined]);
}

/** Tokens for a code or for another token, or a refusal. */
function tokens(form) {
  const isRenewal = form.get('grant_type') === 'refresh_token';
  if (maybe((isRenewal ? 5 : 12) * mood.calm)) {
    const error = pick([
      'invalid_grant',
      'invalid_grant',
      'invalid_client',
      'invalid_request',
      5,
      null,
      undefined,
    ]);
    return pick([
      reply(pick([400, 400, 401, 403, 429, 500, 503]), { error }),
      reply(400, [error]),
      reply(401, Buffer.from('x')),
      undefined,
    ]);
  }
  const long = 'x'.repeat(16384);
  return about({
    token_type: odd(30, pick(['Bearer', 'bearer', 'BEARER']), [
      'Basic',
      'Bearer ',
      '',
      null,
      5,
      undefined,
    ]),
    access_token: odd(30, `access-${below(99)}`, [
      long,
      `${long}x`,
      '',
      'a b',
      'ü',
      'a\n',
      null,
      5,
      undefined,
    ]),
    refresh_token: odd(4, `refresh-${below(99)}`, [
      undefined,
      undefined,
      undefined,
      undefined,
      long,
      `${long}x`,
      '',
      'a b',
      null,
      5,
    ]),
    expires_in: odd(30, pick([300, 3600, 1]), [
      0,
      -1,
      1.5,
      '300',
      2 ** 53,
      2 ** 53 - 1,
      1e300,
      null,
      true,
      undefined,
    ]),
    error: odd(60, undefined, [null, false, 0, '', 'x', {}]),
    id_token: 'unused',
  });
}

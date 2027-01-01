// OpenAI, made up: the sign-in with a ChatGPT account, its models, and the fixes that it writes.
//
// A scene says `chatgpt: { fixes: { really: '' } }`. Its `play` gets the same OpenAI as `chatgpt`, and does there what
// the person does in the browser. Errors that have nothing to do with the account, such as a limit of requests, come
// from a scene's `answer`.
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { START } from '../time.mjs';

const TOKEN = 'test-chatgpt-token';
const REFRESH = 'test-chatgpt-refresh-token';
const ISSUER = 'https://auth.openai.com';
/** What GT Page is called once an account knows it. */
const CLIENT = 'oaiapp_test';
const PLAN = 'resource.invoke chatgpt.tokens.use.direct';
const SCOPES = `openid profile email offline_access ${PLAN}`;

/** Addresses for `hold`, `release` and `answer`. */
export const AT = {
  token: `${ISSUER}/api/accounts/oauth/token`,
  revoke: `${ISSUER}/api/accounts/oauth/revoke`,
  keys: `${ISSUER}/.well-known/jwks.json`,
  models: 'https://api.openai.com/v1/models',
  fixes: 'https://api.openai.com/v1/responses',
};

const MODELS = [
  'GPT-6.3-Astra',
  'GPT-6.2-Sol',
  'GPT-6.1-Terra',
  'GPT-6-Sol',
  'GPT-6-Luna',
];

export const json = (data, status = 200) => ({
  status,
  type: 'application/json',
  text: JSON.stringify(data),
});
/** What OpenAI says instead of an answer. */
export const refusal = (status, code = 'server_error') =>
  json({ error: { code, message: 'For nobody to read.' } }, status);

/** What happens while ChatGPT writes, as one text. */
const events = (...list) => ({
  type: 'text/event-stream',
  text: list
    .map((data) => `event: ${data.type}\ndata: ${JSON.stringify(data)}\n\n`)
    .join(''),
});
/** An answer in two pieces. Without an end it breaks off. */
export function says(text, end = { type: 'response.completed' }) {
  const middle = Math.ceil(text.length / 2);
  const pieces = [text.slice(0, middle), text.slice(middle)].map((delta) => ({
    type: 'response.output_text.delta',
    delta,
  }));
  return events(...pieces, ...(end ? [end] : []));
}

const base64 = (value) =>
  Buffer.from(JSON.stringify(value)).toString('base64url');
let keys;
/** A signed text that says who somebody is. Every run has keys of its own. */
function identity(claims) {
  keys ??= generateKeyPairSync('rsa', { modulusLength: 2048 });
  const text = `${base64({ alg: 'RS256', kid: 'test' })}.${base64(claims)}`;
  const signature = sign('RSA-SHA256', Buffer.from(text), keys.privateKey);
  return `${text}.${signature.toString('base64url')}`;
}

export class OpenAI {
  /** The app around the page, whose browser the person uses. */
  host;
  /** What the person lets GT Page do. */
  scope = SCOPES;
  #isOver = false;
  #renewals = 0;

  /**
   * `models` are names, or `{ slug, display_name, … }` as the API has them, and `main` is the account's own choice.
   *
   * `fixes` says what ChatGPT makes of a marked text: a text, `{ original, replacement }`, nothing if it has no better
   * one, or a list of them, of which it tries the next one when something is wrong with the one before. With
   * `isUnsure` it declines its own fix in the end.
   *
   * With `kept`, somebody has signed in earlier: `{ enabled, model, expires, scopes }`, where `expires` is in
   * milliseconds from the beginning of the scene. If they signed out again it's `{ signedOut: true }`.
   */
  constructor({
    email = 'ada@example.com',
    subject = 'person-ada',
    models = MODELS,
    main,
    fixes = {},
    kept,
  } = {}) {
    Object.assign(this, { email, subject, models, main, fixes });
    this.files = kept ? this.#keep(kept) : {};
    this.sites = {
      [AT.token]: (question) => this.#exchange(question),
      [AT.revoke]: () => json({}),
      [AT.keys]: () => this.#keys(),
      [AT.models]: (question) => this.#check(question) ?? this.#catalog(),
      [AT.fixes]: (question) => this.#check(question) ?? this.#write(question),
    };
  }

  /** What the original's app keeps of an account: apps/desktop/src/chatgpt.ts. */
  #keep({
    enabled = true,
    model = '',
    expires = 3_600_000,
    scopes = SCOPES,
    signedOut,
  }) {
    const account = {
      clientId: CLIENT,
      subject: this.subject,
      email: this.email,
    };
    const active = {
      ...account,
      idToken: 'test.id.token',
      accessToken: TOKEN,
      refreshToken: REFRESH,
      expiresAt: START + expires,
      scopes: scopes.split(' '),
    };
    return {
      '/chatgpt.enc': JSON.stringify({
        hostId: 'urn:uuid:00000000-0000-4000-8000-000000000000',
        account,
        ...(!signedOut && { active }),
        model,
        enabled: enabled && !signedOut,
      }),
      '/chatgpt.startup': signedOut
        ? 'off'
        : enabled
          ? 'active:test'
          : 'paused',
    };
  }

  /** The address to which the browser comes back. `result` is what OpenAI adds to it. */
  back(result = { code: 'test-code', client_id: CLIENT }) {
    const asked = new URL(this.host.opened.at(-1)).searchParams;
    this.asked = asked;
    const back = new URL(asked.get('redirect_uri'));
    back.search = new URLSearchParams({ state: asked.get('state'), ...result });
    return back.href;
  }

  /**
   * The person signs in with the browser. `as` is somebody else, with `{ email, subject }`. Without `hasPlan` they
   * don't let GT Page use their plan, and `result` changes what the browser brings back.
   */
  allow({ as, hasPlan = true, result } = {}) {
    Object.assign(this, as);
    this.scope = hasPlan ? SCOPES : 'openid profile email offline_access';
    const back = { code: 'test-code', client_id: CLIENT, ...result };
    return this.host.browse(this.back(back));
  }

  /** The person cancels in the browser. */
  deny() {
    return this.host.browse(this.back({ error: 'access_denied' }));
  }

  /** OpenAI doesn't accept the app's token any longer. */
  end() {
    this.#isOver = true;
  }

  #keys() {
    keys ??= generateKeyPairSync('rsa', { modulusLength: 2048 });
    const key = keys.publicKey.export({ format: 'jwk' });
    return json({ keys: [{ ...key, kid: 'test', alg: 'RS256', use: 'sig' }] });
  }

  #exchange({ body }) {
    const form = new URLSearchParams(body);
    const isNew = form.get('grant_type') === 'authorization_code';
    if (isNew) {
      const challenge = createHash('sha256')
        .update(form.get('code_verifier'))
        .digest('base64url');
      if (challenge !== this.asked.get('code_challenge'))
        return refusal(400, 'invalid_grant');
    } else if (this.#isOver || form.get('refresh_token') !== REFRESH)
      return refusal(400, 'invalid_grant');
    else this.#renewals++;
    const now = Math.floor(this.host.time.now / 1000);
    return json({
      access_token: this.#token,
      refresh_token: REFRESH,
      expires_in: 3600,
      token_type: 'bearer',
      scope: this.scope,
      ...(isNew && {
        id_token: identity({
          iss: ISSUER,
          aud: form.get('client_id'),
          sub: this.subject,
          email: this.email,
          nonce: this.asked.get('nonce'),
          iat: now,
          exp: now + 3600,
        }),
      }),
    });
  }

  get #token() {
    return this.#renewals ? `${TOKEN}-${this.#renewals + 1}` : TOKEN;
  }

  #check({ headers }) {
    const isKnown = headers.authorization === `Bearer ${this.#token}`;
    return isKnown && !this.#isOver ? undefined : refusal(401, 'invalid_token');
  }

  #catalog() {
    const models = this.models.map((model) =>
      typeof model === 'string'
        ? {
            slug: model.toLowerCase().replaceAll(' ', '-'),
            display_name: model,
            visibility: 'list',
          }
        : model
    );
    return json({ models, default_model: this.main });
  }

  #write({ body }) {
    const passages = JSON.parse(JSON.parse(body).input[0].content);
    return says(
      JSON.stringify({ fixes: passages.map((passage) => this.#fix(passage)) })
    );
  }

  #fix({ id, text, review }) {
    const tries = [this.fixes[text] ?? null]
      .flat()
      .map((fix) =>
        fix === null || typeof fix === 'string' ? { replacement: fix } : fix
      );
    const answer = ({ original = null, replacement = null }, decision) => ({
      id,
      ...(decision && { decision }),
      original,
      replacement,
    });
    if (!review) return answer(tries[0]);
    const last = tries.findIndex(
      ({ original, replacement }) =>
        original === review.original && replacement === review.replacement
    );
    if (!review.problems.length && !review.copiesContext)
      return answer({}, tries[last]?.isUnsure ? 'decline' : 'approve');
    const next = tries[last + 1];
    return next ? answer(next, 'revise') : answer({}, 'decline');
  }
}

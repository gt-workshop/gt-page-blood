// Pangram, made up: the sign-in, and the check that says which passages read as if a machine wrote them.
//
// A scene says `pangram: { finds: { 'A line to flag.': 0.95 } }`. Its `play` gets the same Pangram as `pangram`, and does
// there what the person does in the browser. Errors come from a scene's `answer`.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { START } from '../time.mjs';
import { json } from './openai.mjs';

const TOKEN = 'test-pangram-token';
const REFRESH = 'test-pangram-refresh-token';
const PLACE = 'https://mcp.pangram.com';
const ISSUER = 'https://straightforward-velocity-64.authkit.app';
/** What the website says about GT Page to those who let it in. Its address is the name of GT Page there. */
const ABOUT = JSON.parse(
  readFileSync(
    new URL('../../../apps/page/public/oauth/client.json', import.meta.url),
    'utf8'
  )
);

/** Addresses for `hold`, `release` and `answer`. */
export const AT = {
  place: `${PLACE}/.well-known/oauth-protected-resource`,
  server: `${ISSUER}/.well-known/oauth-authorization-server`,
  about: ABOUT.client_id,
  register: `${ISSUER}/oauth2/register`,
  token: `${ISSUER}/oauth2/token`,
  revoke: `${ISSUER}/oauth2/revoke`,
  check: `${PLACE}/mcp`,
};

/** What the server says about itself. */
export const SERVER = {
  issuer: ISSUER,
  authorization_endpoint: `${ISSUER}/oauth2/authorize`,
  token_endpoint: AT.token,
  revocation_endpoint: AT.revoke,
  registration_endpoint: AT.register,
  code_challenge_methods_supported: ['S256'],
  client_id_metadata_document_supported: true,
};

/**
 * Another answer to one step of a check, such as tools/call: `{ result }` or `{ error }`, or a whole answer with a
 * status or a type.
 */
export const says =
  (step, answer) =>
  ({ body }) => {
    const { id, method } = JSON.parse(body);
    if (method !== step) return undefined;
    const isWhole = 'status' in answer || 'type' in answer;
    return isWhole ? answer : json({ jsonrpc: '2.0', id, ...answer });
  };
/** Another answer to the check itself, in the form in which Pangram's own program gives it. */
export const found = (structuredContent) =>
  says('tools/call', { result: { structuredContent } });
const problem = (status, error) => json({ error }, status);

export class Pangram {
  /** The app around the page, whose browser the person uses. */
  host;
  #isOver = false;
  #renewals = 0;

  /**
   * `finds` says how certain Pangram is about a passage: a number, High, Medium, Low, or nothing if it doesn't say. An
   * object is what it says about the passage instead. Other texts were written by people. It takes `polls` more
   * questions until a result is ready, and `form` gives it another form, or a whole answer with a type.
   *
   * With `kept`, somebody has signed in earlier: `{ enabled, expires }`, where `expires` is in milliseconds from the
   * beginning of the scene.
   */
  constructor({ finds = {}, polls = 0, form, kept } = {}) {
    Object.assign(this, { finds, polls, form });
    this.files = kept ? this.#keep(kept) : {};
    this.sites = {
      [AT.place]: json({
        resource: AT.check,
        authorization_servers: [ISSUER],
      }),
      [AT.server]: json(SERVER),
      [AT.about]: json(ABOUT),
      [AT.register]: json({ client_id: 'client_test' }, 201),
      [AT.token]: (question) => this.#exchange(question),
      [AT.revoke]: json({}),
      [AT.check]: (question) => this.#answer(question),
    };
  }

  /** What the original's app keeps of an account: apps/desktop/src/pangram.ts. */
  #keep({ enabled = true, expires = 3_600_000 }) {
    return {
      '/pangram.enc': JSON.stringify({
        clientId: ABOUT.client_id,
        accessToken: TOKEN,
        refreshToken: REFRESH,
        expires: START + expires,
        ...(enabled && { automatic: 'active:test' }),
      }),
      ...(enabled && { '/pangram.startup': 'active:test' }),
    };
  }

  /** The address to which the browser comes back. `result` is what Pangram adds to it. */
  back(result = { code: 'test-code' }) {
    this.asked = new URL(this.host.opened.at(-1)).searchParams;
    const back = new URL(this.asked.get('redirect_uri'));
    back.search = new URLSearchParams({
      state: this.asked.get('state'),
      iss: ISSUER,
      ...result,
    });
    return back.href;
  }

  /** The person signs in with the browser. `result` changes what it brings back. */
  allow(result) {
    return this.host.browse(this.back({ code: 'test-code', ...result }));
  }

  /** The person cancels in the browser. */
  deny() {
    return this.host.browse(this.back({ error: 'access_denied' }));
  }

  /** Pangram doesn't accept the app's token any longer. */
  end() {
    this.#isOver = true;
  }

  get #token() {
    return this.#renewals ? `${TOKEN}-${this.#renewals + 1}` : TOKEN;
  }

  #exchange({ body }) {
    const form = new URLSearchParams(body);
    if (form.get('grant_type') === 'authorization_code') {
      const challenge = createHash('sha256')
        .update(form.get('code_verifier'))
        .digest('base64url');
      if (challenge !== this.asked.get('code_challenge'))
        return problem(400, 'invalid_grant');
    } else if (this.#isOver || form.get('refresh_token') !== REFRESH)
      return problem(400, 'invalid_grant');
    else this.#renewals++;
    return json({
      access_token: this.#token,
      refresh_token: REFRESH,
      expires_in: 3600,
      token_type: 'Bearer',
    });
  }

  #answer({ headers, body }) {
    if (this.#isOver || headers.authorization !== `Bearer ${this.#token}`)
      return problem(401, 'invalid_token');
    const { id, method, params } = JSON.parse(body);
    if (method === 'notifications/initialized') return { status: 202 };
    const say = (value) => json({ jsonrpc: '2.0', id, result: value });
    if (method === 'initialize')
      return {
        ...say({
          protocolVersion: params.protocolVersion,
          capabilities: { tools: {} },
        }),
        headers: { 'mcp-session-id': 'test-session' },
      };
    if (method === 'tools/list')
      return say({
        tools: [
          {
            name: 'check_for_ai',
            inputSchema: {
              properties: { text: {}, include_segments: {}, task_id: {} },
            },
          },
        ],
      });
    const answer = { structuredContent: this.#check(params.arguments) };
    const formed = this.form?.(answer, id) ?? answer;
    return 'type' in formed ? formed : say(formed);
  }

  #check({ text, task_id: task }) {
    if (text !== undefined) Object.assign(this, { text, left: this.polls });
    else this.left--;
    if (this.left > 0)
      return { stage: 'STAGE_RUNNING', task_id: task ?? 'task' };
    return { stage: 'STAGE_SUCCESS', ...this.judge(this.text) };
  }

  /** What Pangram finds in a text. It counts characters, and not the units in which JavaScript counts. */
  judge(text) {
    const length = (part) => Array.from(part).length;
    const windows = Object.entries(this.finds).flatMap(([quote, level]) =>
      text
        .split(quote)
        .slice(0, -1)
        .map((_, i, parts) => {
          const start = length(parts.slice(0, i + 1).join(quote));
          return {
            label: 'AI-Generated',
            text: quote,
            start_index: start,
            end_index: start + length(quote),
            ...(typeof level === 'number' && { calibrated_confidence: level }),
            ...(typeof level === 'string' && { confidence: level }),
            ...(typeof level === 'object' && level),
          };
        })
    );
    const isHuman = { label: 'Human Written', text };
    return { text, windows: windows.length ? windows : [isHuman] };
  }
}

// Pangram's server as the tests make it up: what it says in one check, mostly as it should.
import { pangramRanges } from '../../../apps/desktop/src/pangramRanges.ts';
import { answerTo } from './answers.mjs';
import { reply } from './servers.mjs';
import { below, maybe, mood, odd, pick, prose } from './texts.mjs';

const between = (n) => ' '.repeat(n);
/** What a server can say when it refuses, in words that matter or in others. */
const words = () =>
  pick([
    'Insufficient API credits',
    'insufficient credit',
    `INSUFFICIENT${pick(['x', '\n', '🦊', 'é']).repeat(13 + below(5))}${between(below(6))}credits`,
    `insufficient ${between(28 + below(4))}credit`,
    'insufficient funds, insufficient credits',
    'Your credit balance is low',
    'out of credits',
    'Payment required',
    'Rate limit reached',
    'too many requests',
    'The text is too short',
    'Too long',
    'a minimum length of 50',
    'Minimum of 50 words',
    'maximum length',
    'above the maximum of 5',
    'minimum words',
    'Something else',
    'café',
    `${pick(['x', 'é', '🦊', '"', '\n']).repeat(below(2100))} rate limit`,
  ]);
const refusal = () =>
  pick([
    words(),
    { message: words() },
    { code: 1, message: words() },
    [words()],
    null,
    5,
    true,
    undefined,
  ]);

const TEXT = { type: 'string' };
const tool = (name, properties) => ({
  name,
  inputSchema: { type: 'object', properties },
});
function tools() {
  const properties = {
    text: odd(40, TEXT, [undefined, null, false, 0, '', true]),
    include_segments: odd(40, { type: 'boolean' }, [undefined, null, false]),
    task_id: odd(20, TEXT, [undefined, null, '']),
  };
  const own = tool(
    'check_for_ai',
    odd(40, properties, [undefined, null, [], 'x', {}])
  );
  const list = [
    ...(maybe(3) ? [tool('other', {})] : []),
    ...(maybe(20) ? [pick([null, 5, 'check_for_ai', { name: 5 }, []])] : []),
    odd(40, own, [
      tool('Check_for_ai', properties),
      { name: 'check_for_ai' },
      { name: 'check_for_ai', inputSchema: [properties] },
    ]),
    ...(maybe(10) ? [tool('check_for_ai', {})] : []),
  ];
  return odd(40, { tools: list, nextCursor: undefined }, [
    {},
    { tools: {} },
    { tools: [] },
    { tools: null },
    { tools: 'check_for_ai' },
  ]);
}

/** What Pangram finds in the text, and most of the time the original agrees. */
function finding(text) {
  for (;;) {
    const answer = answerTo(text);
    if (maybe(8)) return answer;
    try {
      pangramRanges(text, answer);
      return answer;
    } catch {
      // Another one, then.
    }
  }
}

/** What the tool found, or how far it is. `task` is the number that it gave the check. */
function outcome(text, task, isLast) {
  const pending = {
    stage: pick(['STAGE_PENDING', 'STAGE_RUNNING', null, '']),
    task_id: task,
  };
  if (!isLast)
    return odd(20, pending, [
      {
        ...pending,
        task_id: pick([
          '',
          'a b',
          'ü',
          'x'.repeat(257),
          'x'.repeat(256),
          5,
          null,
          undefined,
          `${task}0`,
        ]),
      },
      { task_id: task },
      { ...pending, [pick(['windows', 'segments'])]: [] },
      { stage: 'STAGE_FAILED', error: refusal(), task_id: task },
      { stage: 'STAGE_FAILED' },
    ]);
  const answer = finding(text);
  return odd(20, answer, [
    { ...answer, stage: 'STAGE_SUCCESS' },
    { ...answer, stage: undefined, windows: 5 },
    { ...answer, stage: null },
    { stage: 'STAGE_SUCCESS' },
    { stage: 'STAGE_FAILED', error: refusal() },
    {},
    [answer],
    null,
  ]);
}
/** The same as the result of a tool. */
function resultOf(data) {
  const said = { type: 'text', text: JSON.stringify(data) };
  const content = odd(
    30,
    [
      ...(maybe(4)
        ? [{ type: 'text', text: pick(['Here it is:', '', 'nul']) }]
        : []),
      ...(maybe(6)
        ? [
            pick([
              null,
              { type: 'image' },
              { type: 'text' },
              5,
              { type: 'image', text: '{}' },
            ]),
          ]
        : []),
      said,
      ...(maybe(6) ? [{ type: 'text', text: '{}' }] : []),
    ],
    [
      undefined,
      null,
      [],
      {},
      [{ type: 'text', text: 'null' }],
      [{ type: 'text', text: '[]' }],
    ]
  );
  const result = {
    content,
    isError: odd(40, pick([undefined, false]), [true, 1, 'no', 0, '', null]),
  };
  if (result.isError)
    result.content = odd(
      8,
      [{ type: 'text', text: words() }],
      [undefined, null, words(), { text: words() }]
    );
  if (maybe(2))
    result.structuredContent = odd(20, data, [
      null,
      false,
      0,
      '',
      [],
      5,
      'x',
      { ...data },
    ]);
  return result;
}

/** A message as JSON, or something that isn't one. */
function message(id, result) {
  const whole = {
    jsonrpc: odd(60, '2.0', ['1.0', 2, undefined]),
    id: odd(60, id, [String(id), id + 1, null, undefined, 1]),
    result: odd(60, result, [undefined, null, [], [result], 'x', 5]),
  };
  if (maybe(30 * mood.calm))
    whole.error = pick([
      null,
      false,
      0,
      '',
      refusal(),
      { code: -32000, message: words() },
    ]);
  return JSON.stringify(
    odd(80, whole, [[whole], null, 'x', 5]),
    null,
    pick([0, 0, 1])
  );
}
const progress = () =>
  pick([
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'notifications/progress',
      params: { progress: below(9), message: prose(3) },
    }),
    JSON.stringify({
      jsonrpc: '2.0',
      id: 99,
      result: { stage: 'STAGE_FAILED' },
    }),
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'notifications/message',
      error: null,
    }),
  ]);
const rubbish = () => pick(['x', '{', '[]', 'null', '"x"', '']);

/** Messages as a stream of events. */
function stream(messages) {
  const end = pick(['\n', '\n', '\r\n']);
  let out = maybe(12) ? '\ufeff' : '';
  for (const text of messages) {
    if (maybe(5))
      out += `: ${pick(['ping', 'data: x', ''])}${end}${maybe(2) ? end : ''}`;
    if (maybe(2)) out += `event: message${end}`;
    if (maybe(4)) out += `id: ${below(9)}${end}`;
    for (const line of text.split('\n'))
      out += pick(['data: ', 'data: ', 'data:', 'data:  ']) + line + end;
    if (maybe(9)) out += `retry: 5${end}`;
    out += end.repeat(maybe(9) ? 2 : 1);
  }
  // The last event may not be ended.
  return maybe(5) ? out.slice(0, -pick([1, 1, 2, 3, 4])) : out;
}

/** Bytes that come in pieces, which can end anywhere. */
function cut(body) {
  const ends = Array.from({ length: below(5) }, () =>
    below(body.length + 1)
  ).sort((a, b) => a - b);
  return [0, ...ends].map((from, i) => body.subarray(from, ends[i]));
}

/** What comes back for message `id`. */
function answerWith(id, result, more) {
  const own = message(id, result);
  const isStream = maybe(2);
  const text = isStream
    ? stream([
        ...Array.from({ length: below(3) }, progress),
        ...(maybe(40 * mood.calm) ? [rubbish()] : []),
        own,
        ...(maybe(4) ? [pick([progress, rubbish])()] : []),
      ])
    : odd(60, own, [rubbish()]);
  const types = isStream
    ? [
        'text/event-stream',
        'text/event-stream; charset=utf-8',
        ' text/event-stream ;x',
      ]
    : [
        'application/json',
        'application/json;charset=utf-8',
        'application/json ; x',
      ];
  const type = odd(40, pick(types), [
    'text/html',
    undefined,
    '',
    'Application/JSON',
    'text/event-stream',
    'application/json',
    'application/json, text/html',
  ]);
  const made = reply(
    odd(
      25,
      200,
      [
        201, 202, 203, 204, 205, 302, 400, 401, 402, 403, 404, 413, 422, 429,
        500, 503,
      ]
    ),
    Buffer.from(text),
    type,
    more
  );
  if (maybe(60 * mood.calm)) {
    // Something that isn't UTF-8 counts once it is read, so here all of it comes at once.
    const at = below(made.body.length + 1);
    made.body = Buffer.concat([
      made.body.subarray(0, at),
      Buffer.from([0xff]),
      made.body.subarray(at),
    ]);
  } else made.pieces = cut(made.body);
  return odd(80, made, [undefined]);
}

/** Everything that the server says in one check. */
export function conversation(text) {
  const version = odd(25, pick(['2025-11-25', '2025-06-18', '2025-03-26']), [
    '2024-11-05',
    undefined,
    null,
    5,
    '',
  ]);
  const hello = {
    protocolVersion: version,
    capabilities: { tools: {} },
    serverInfo: { name: 'Pangram' },
  };
  const session = pick([
    {},
    { 'Mcp-Session-Id': 's-1' },
    { 'Mcp-Session-Id': ' a=b; c ' },
    { 'Mcp-Session-Id': '' },
  ]);
  const task = pick(['task_1', 'a', 'A-b_9']);
  const waits = pick([0, 0, 1, 2, 5]);
  return [
    answerWith(1, hello, session),
    odd(30, reply(202, Buffer.alloc(0), undefined), [
      reply(200, 'x'),
      reply(204),
      reply(500, 'rate limit'),
      reply(401),
      undefined,
    ]),
    answerWith(3, tools(), session),
    ...Array.from({ length: waits + 1 }, (_, i) =>
      answerWith(4 + i, resultOf(outcome(text, task, i === waits)))
    ),
  ];
}

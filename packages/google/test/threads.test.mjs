// Our comment threads against the original's, in two made-up worlds that are the same: a person who writes, posts, gives up
// and looks again, others who comment too, and a network that is slow and breaks.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GoogleThreads } from '../../../apps/page/src/library/googleThreads.ts';
import { Chance, seed } from '../../doc/test/random.mjs';
import { GoogleThreads as OurThreads } from './threads.mjs';
import { Google, Time } from './world.mjs';

/** What a person can write or do, which doesn't always make sense. */
function command(c, threads = []) {
  const thread =
    c.is(0.9) && threads.length ? c.pick(threads) : { id: 'gone', replies: [] };
  const target = {
    thread: thread.id,
    ...(c.is(0.5) &&
      thread.replies.length && { reply: c.pick(thread.replies).id }),
  };
  const text = c.pick(['Thanks!', 'é😀', 'Why?']);
  const anchor = {
    revision: c.pick(['r1', 'r0']),
    range: { tabId: 't.0', startIndex: 1, endIndex: 2 + c.below(3) },
  };
  return c.pick([
    {
      kind: 'create',
      text,
      quote: c.pick([undefined, 'quoted']),
      ...(c.is(0.5) && { anchor }),
    },
    { kind: 'reply', thread: thread.id, text },
    { kind: 'edit', ...target, text },
    { kind: 'delete', ...target },
    { kind: 'resolve', thread: thread.id, resolved: c.is(0.7) },
  ]);
}

async function talk(own, counts) {
  const time = new Time();
  const c = new Chance(own);
  const options = { failures: c.pick([0, 0.1, 0.3]), slow: c.pick([0, 0.2]) };
  const people = [GoogleThreads, OurThreads].map((Threads) => {
    const google = new Google(own, time, options);
    const log = [];
    const threads = new Threads(google.client, 'one', () =>
      log.push([Date.now(), 'changed'])
    );
    return { google, threads, log };
  });
  const happened = [];
  const state = ({ google, threads, log }) => {
    const {
      threads: all,
      draft,
      readingError,
      writingError,
      posting,
    } = threads.snapshot();
    return {
      all,
      draft,
      readingError,
      writingError,
      posting: !!posting,
      log,
      asked: google.log.map((line) => JSON.parse(line)),
    };
  };
  const check = () =>
    assert.deepEqual(
      state(people[1]),
      state(people[0]),
      happened.slice(-8).join('\n')
    );
  try {
    for (let i = 0; i < 60; i++) {
      const what = c.pick([
        'refresh',
        'refresh',
        'force',
        'compose',
        'compose',
        'giveUp',
        'post',
        'post',
        'do',
        'others',
        'others',
      ]);
      const made = command(c, people[0].threads.snapshot().threads);
      happened.push(`${Date.now() - 1e9} ${what} ${JSON.stringify(made)}`);
      for (const { google, threads, log } of people) {
        if (what === 'refresh' || what === 'force')
          void threads.refresh(what === 'force');
        else if (what === 'compose' && made.text) threads.compose(made);
        else if (what === 'giveUp') threads.compose();
        else if (what === 'others') google.discuss('one');
        else if (what === 'do' || threads.snapshot().draft)
          void threads
            .post(what === 'do' ? made : threads.snapshot().draft)
            .then((id) => log.push([Date.now(), 'posted', id ?? '']));
      }
      await time.settle();
      check();
      await time.pass(c.next() * c.pick([20, 300, 1500, 9000]), check);
    }
    await time.pass(20000, check);
    for (const line of people[0].google.log)
      counts[JSON.parse(line)[1]] = (counts[JSON.parse(line)[1]] ?? 0) + 1;
  } finally {
    time.end();
  }
}

test('the same is posted, shown and read again as in the original', async () => {
  const counts = {};
  for (let i = 0; i < 150 * Number(process.env.TIMES ?? 1); i++) {
    const own = (seed + i * 7919) >>> 0;
    await talk(own, counts).catch((error) => {
      throw new Error(`Run it again with SEED=${own}\n${error.message}`, {
        cause: error,
      });
    });
  }
  console.log(JSON.stringify(counts));
  for (const kind of [
    'comments',
    'createComment',
    'insertComment',
    'reply',
    'setResolved',
    'editComment',
    'deleteComment',
  ])
    assert.ok(counts[kind] > 5, kind);
});

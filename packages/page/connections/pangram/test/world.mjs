// What the original and ours have in common: servers that answer both the same, and chance.
import crypto from 'node:crypto';
import { syncBuiltinESMExports } from 'node:module';
import { resource } from '../../../../../apps/desktop/src/pangramAuth.ts';
import { conversation } from '../../../../pangram/test/pangram.mjs';
import { signinReply } from '../../../../pangram/test/signins.mjs';
import { below, maybe, pick } from '../../../../pangram/test/texts.mjs';
import { wait } from '../../../test/clock.mjs';

/** Most servers are quick, and some take longer than anybody waits. */
const slow = (reply) => ({
  reply,
  ms: maybe(90) ? pick([16_000, 130_000]) : pick([0, 0, 5, 40, 300, 1500]),
});

/** Says the same to everybody, as long as they ask the same. */
export class Servers {
  #replies = new Map();
  #talks = [];
  /** The line that one computer has to them. It keeps what was `asked`, and what it is `waiting` for. */
  line(clock) {
    const asked = [];
    const waiting = new Set();
    const counts = new Map();
    const count = (what) => {
      counts.set(what, (counts.get(what) ?? 0) + 1);
      return counts.get(what);
    };
    let talk;
    const answer = (url, body) => {
      if (url === resource) {
        const { method, params } = JSON.parse(body);
        if (method === 'initialize') talk = this.#talk(count(method));
        return talk(params);
      }
      const key = `${count(url)} ${url}`;
      if (!this.#replies.has(key))
        this.#replies.set(key, slow(signinReply(url, body)));
      return this.#replies.get(key);
    };
    return {
      asked,
      waiting,
      async fetch(url, { method = 'GET', headers, body, redirect, signal }) {
        const sent = String(body ?? '');
        const pass = new Headers(headers).get('authorization');
        asked.push({ at: clock.now, method, url, sent, pass, redirect });
        const { reply, ms } = answer(url, sent);
        const request = asked.at(-1);
        waiting.add(request);
        try {
          if (ms) await wait(ms, signal);
        } finally {
          waiting.delete(request);
        }
        if (!reply) throw new TypeError('fetch failed');
        const { status, headers: given } = reply;
        const isEmpty = [204, 205, 304].includes(status);
        return new Response(isEmpty ? null : reply.body, {
          status,
          headers: given,
        });
      },
    };
  }
  /** One of their conversations with Pangram's server. What that finds depends on the text, which comes with the fourth message. */
  #talk(n) {
    const talk = (this.#talks[n] ??= {
      opening: conversation('').slice(0, 3).map(slow),
    });
    let at = 0;
    return (params) => {
      if (at < 3) return talk.opening[at++];
      talk.rest ??= conversation(params.arguments.text).slice(3).map(slow);
      return talk.rest[at++ - 3] ?? slow(undefined);
    };
  }
}

/** Gives both the same bytes by chance. */
export class Chance {
  #drawn = [];
  line() {
    let at = 0;
    return (n) =>
      (this.#drawn[at++] ??= Uint8Array.from({ length: n }, () => below(256)));
  }
  /** Gives the original its bytes. */
  mock(t) {
    const bytes = this.line();
    t.mock.method(crypto, 'randomBytes', (n) => Buffer.from(bytes(n)));
    syncBuiltinESMExports();
  }
}

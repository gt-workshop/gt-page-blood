import type {
  AsyncPlugin,
  BatchPlugin,
  CoreIssue,
  Issue,
  PluginContext,
} from './contract.js';
import { errorMessage, failureMessage } from './errors.js';
import { collectIssues } from './issues.js';

type Work<U> = { units: U[]; controller: AbortController; remaining: number };
type Queue<U extends { context: PluginContext }> = {
  plugin: AsyncPlugin | BatchPlugin;
  // All plugins in a scope traverse the same insertion-ordered queue.
  inputs: Set<U>;
  cursor?: Iterator<U> | undefined;
  needed(unit: U): boolean;
  waiting: number;
  active: number;
  running: Map<U, Work<U>>;
  timer?: ReturnType<typeof setTimeout> | undefined;
  changed: boolean;
  finish(unit: U, issues: CoreIssue[], failure?: string): void;
};

/** Share a round-robin concurrency limit across all active plugins. */
export function createScheduler<U extends { context: PluginContext }>(
  limit: number,
  notify: () => void
) {
  type Job = Queue<U>;
  const queues: Job[] = [];
  let active = 0;
  let cursor = 0;
  let stopped = false;
  let publishTimer: ReturnType<typeof setTimeout> | undefined;

  function pending() {
    return queues
      .filter((q) => q.waiting || q.active)
      .map((q) => q.plugin.name);
  }

  function publish() {
    if (publishTimer !== undefined) clearTimeout(publishTimer);
    publishTimer = undefined;
    if (!stopped) notify();
  }

  async function run(q: Job, work: Work<U>) {
    const { plugin } = q;
    const { signal } = work.controller;
    // A second edit can remove part of this batch before the dispatch microtask.
    // Freeze the input order at dispatch, then ignore later cancellations on commit.
    const units =
      work.remaining === work.units.length
        ? work.units
        : work.units.filter((unit) => q.running.get(unit) === work);
    const first = units[0]!; // Empty jobs are aborted before dispatch.
    const locale = first.context.locale;
    function commit(unit: U, findings: Iterable<Issue>) {
      if (q.running.get(unit) !== work) return;
      const issues = collectIssues(unit.context.text, plugin.name, findings);
      // Iterating findings can run plugin code that cancels this input.
      if (q.running.get(unit) === work) q.finish(unit, issues);
    }
    function fail(unit: U, cause: unknown) {
      if (q.running.get(unit) === work)
        q.finish(unit, [], failureMessage(cause));
    }
    try {
      if ('runBatch' in plugin) {
        const texts = Object.freeze(units.map((unit) => unit.context.text));
        const results = await plugin.runBatch(
          Object.freeze({ texts, locale, signal })
        );
        if (!Array.isArray(results) || results.length !== units.length)
          throw new TypeError(errorMessage('invalidBatch', plugin.name));
        for (const [i, unit] of units.entries()) {
          // Even reading a result can throw. Leave previous successes intact.
          try {
            commit(unit, results[i]!);
          } catch (cause) {
            fail(unit, cause);
          }
        }
      } else {
        const output = await plugin.run(
          Object.freeze({ ...first.context, signal })
        );
        commit(first, output);
      }
    } catch (cause) {
      for (const unit of units) fail(unit, cause);
    } finally {
      if (!signal.aborted) {
        for (const unit of units)
          if (q.running.get(unit) === work) q.running.delete(unit);
        q.active--;
        active--;
        pump();
        // Coalesce fast completions but publish the final result immediately.
        if (!active && !pending().length) publish();
        else publishTimer ??= setTimeout(publish, 0);
      }
    }
  }

  function pump() {
    let skipped = 0;
    while (!stopped && active < limit && skipped < queues.length) {
      const q = queues[cursor]!;
      cursor = (cursor + 1) % queues.length;
      if (
        q.timer !== undefined ||
        !q.waiting ||
        q.active >= (q.plugin.concurrency ?? limit)
      ) {
        skipped++;
        continue;
      }
      skipped = 0;
      const size = 'batchSize' in q.plugin ? q.plugin.batchSize : 1;
      const units: U[] = [];
      q.cursor ??= q.inputs.values();
      while (q.waiting && units.length < size) {
        const unit = q.cursor.next().value as U;
        if (q.running.has(unit) || !q.needed(unit)) continue;
        units.push(unit);
        q.waiting--;
      }
      if (!q.waiting) q.cursor = undefined;
      const work = {
        units,
        controller: new AbortController(),
        remaining: units.length,
      };
      for (const unit of units) q.running.set(unit, work);
      q.active++;
      active++;
      // Defer user code until the edit commits and local findings are published.
      void Promise.resolve().then(() => {
        if (!work.controller.signal.aborted) return run(q, work);
      });
    }
  }

  function register(
    plugin: AsyncPlugin | BatchPlugin,
    inputs: Set<U>,
    needed: Job['needed'],
    finish: Job['finish']
  ) {
    const q: Job = {
      plugin,
      inputs,
      needed,
      finish,
      waiting: 0,
      active: 0,
      running: new Map(),
      changed: false,
    };
    queues.push(q);
    return {
      add(rewind = false) {
        if (rewind) q.cursor = undefined;
        q.waiting++;
        q.changed = true;
      },
      cancel(unit: U) {
        const work = q.running.get(unit);
        if (!work) {
          if (q.needed(unit)) q.waiting--;
          if (!q.waiting) q.cursor = undefined;
          return;
        }
        q.running.delete(unit);
        // A batch may still be useful to other, unchanged units.
        if (!--work.remaining) {
          q.active--;
          active--;
          work.controller.abort();
        }
      },
    };
  }

  function start(flush = false) {
    for (const q of queues) {
      if (q.changed || flush || !q.waiting) {
        clearTimeout(q.timer);
        q.timer = undefined;
        if (!flush && q.waiting && q.plugin.debounce)
          q.timer = setTimeout(() => {
            q.timer = undefined;
            pump();
          }, q.plugin.debounce);
        q.changed = false;
      }
    }
    pump();
  }

  function dispose() {
    stopped = true;
    if (publishTimer !== undefined) clearTimeout(publishTimer);
    for (const q of queues) {
      if (q.timer !== undefined) clearTimeout(q.timer);
      for (const work of q.running.values()) work.controller.abort();
      q.running.clear();
      q.cursor = undefined;
    }
  }

  return { register, pending, start, dispose };
}

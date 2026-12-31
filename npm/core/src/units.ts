import type { BlockPosition } from './blocks.js';
import { contexts, sameInput } from './contexts.js';
import { collectIssues, type RegisteredUnitPlugin } from './issues.js';
import { createScheduler } from './scheduler.js';
import type {
  Analysis,
  CoreIssue,
  Scope,
  SyncPlugin,
  PluginContext,
} from './contract.js';

export type RankedIssue = CoreIssue & { index: number };
type ScopeGroup = {
  units: Map<string, CachedUnit[]>;
  cache: boolean;
  pending: Set<CachedUnit>;
  local: { index: number; plugin: SyncPlugin; namespace: string }[];
  remote: {
    add(rewind?: boolean): void;
    cancel(unit: CachedUnit): void;
  }[];
};
type CachedUnit = {
  context: PluginContext;
  group: ScopeGroup;
  head?: Occurrence | undefined;
  findings?: RankedIssue[];
  // Sync plugins all finish on insertion. Async plugins can finish separately.
  settled: boolean;
  completed: number;
  extra?: Uint32Array | undefined;
  remaining: number;
  failures?: Map<number, { plugin: string; message: string }> | undefined;
};
export type Occurrence = {
  unit: CachedUnit;
  block: BlockPosition;
  offset: number;
  previous?: Occurrence | undefined;
  next?: Occurrence | undefined;
};

/** One index per scope and one history budget across the document. */
export function createUnitCache(
  plugins: RegisteredUnitPlugin[],
  historyBytes: number,
  concurrency: number,
  notify: () => void
) {
  type Unit = CachedUnit;
  const scheduler = createScheduler<Unit>(concurrency, notify);
  const groups = new Map<Scope, ScopeGroup[]>();
  const history = new Map<Unit, number>();
  const matched = new Set<Unit>();
  const failed = new Set<Unit>();
  const versioned: {
    read: () => string | undefined;
    current: string | undefined;
    group: ScopeGroup;
    index: number;
    bit: number;
    plugin: RegisteredUnitPlugin['plugin'];
    namespace: string;
  }[] = [];
  let bytes = 0;

  function save(unit: Unit, index: number, issues: CoreIssue[]) {
    if (!issues.length) return;
    if (unit.head) matched.add(unit);
    const found = (unit.findings ??= []);
    for (const issue of issues) found.push({ ...issue, index });
  }

  for (const { index, plugin, namespace, version } of plugins) {
    const byScope = groups.get(plugin.scope) ?? [];
    const cache = plugin.cache !== false;
    let group = byScope.find((g) => g.cache === cache);
    if (!group) {
      group = {
        cache,
        units: new Map(),
        pending: new Set(),
        local: [],
        remote: [],
      };
      byScope.push(group);
      groups.set(plugin.scope, byScope);
    }
    if (version)
      versioned.push({
        read: version,
        current: version(),
        group,
        index,
        bit: group.remote.length,
        plugin,
        namespace,
      });
    if (plugin.mode === 'async') {
      const bit = group.remote.length;
      group.remote.push(
        scheduler.register(
          plugin,
          group.pending,
          (unit) => !complete(unit, bit) && !unit.failures?.has(bit),
          (unit, issues, failure) => {
            if (!--unit.remaining) {
              unit.group.pending.delete(unit);
              // Once every plugin succeeds a single flag covers all clean results.
              if (failure === undefined && !unit.failures) {
                unit.settled = true;
                unit.extra = undefined;
                save(unit, index, issues);
                return;
              }
            }
            if (failure !== undefined) {
              failed.add(unit);
              (unit.failures ??= new Map()).set(bit, {
                plugin: plugin.name,
                message: failure,
              });
              return;
            }
            if (bit < 32) unit.completed |= 1 << bit;
            else unit.extra![(bit >>> 5) - 1]! |= 1 << (bit & 31);
            save(unit, index, issues);
          }
        )
      );
    } else group.local.push({ plugin, index, namespace });
  }

  function complete(unit: Unit, bit: number) {
    if (unit.settled) return true;
    const flags = bit < 32 ? unit.completed : unit.extra![(bit >>> 5) - 1]!;
    return (flags & (1 << (bit & 31))) !== 0;
  }

  // Version changes are rare. Only then visit the existing units. New units
  // acquired by this edit already use the new version. Other plugins, including
  // their in-flight requests, keep the same text, findings and completion bits.
  function prepareRefresh() {
    if (!versioned.length) return;
    const changes: {
      entry: (typeof versioned)[number];
      next: string | undefined;
      units: Unit[];
    }[] = [];
    for (const entry of versioned) {
      const next = entry.read();
      if (next !== entry.current)
        changes.push({
          entry,
          next,
          units: Array.from(entry.group.units.values()).flat(),
        });
    }
    if (!changes.length) return;
    const obsolete = new Set<Unit>();
    function apply(leaving: ReadonlySet<BlockPosition>) {
      const updates = [];
      for (const { entry, units } of changes) {
        const { plugin, namespace } = entry;
        for (const unit of units) {
          if (!unit.head) continue;
          let link: Occurrence | undefined = unit.head;
          while (link && leaving.has(link.block)) link = link.next;
          if (!link) {
            // A model change and deletion can occur in the same edit. Never
            // send deleted text for analysis or retain its stale result for undo.
            obsolete.add(unit);
            continue;
          }
          const issues =
            plugin.mode === 'sync'
              ? collectIssues(
                  unit.context.text,
                  namespace,
                  plugin.run(unit.context)
                )
              : undefined;
          updates.push({ entry, unit, issues });
        }
      }
      // Commit only after all synchronous plugins have returned successfully.
      for (const { entry, next, units } of changes) {
        entry.current = next;
        for (const unit of units) {
          if (unit.head || !history.has(unit)) continue;
          bytes -= history.get(unit)!;
          history.delete(unit);
          forget(unit);
        }
      }
      for (const {
        entry: { index, bit },
        unit,
        issues,
      } of updates) {
        if (unit.findings) {
          unit.findings = unit.findings.filter((f) => f.index !== index);
          if (!unit.findings.length) matched.delete(unit);
        }
        if (issues) save(unit, index, issues);
        else restart(unit, bit);
      }
    }
    return { apply, obsolete };
  }

  function restart(unit: Unit, bit: number) {
    const { remote, pending } = unit.group;
    const queue = remote[bit]!;
    if (complete(unit, bit) || unit.failures?.has(bit)) unit.remaining++;
    else queue.cancel(unit);
    if (unit.failures?.delete(bit) && !unit.failures.size) {
      unit.failures = undefined;
      failed.delete(unit);
    }
    if (unit.settled) {
      unit.settled = false;
      unit.completed = -1;
      if (remote.length > 32)
        unit.extra = new Uint32Array(Math.ceil(remote.length / 32) - 1).fill(
          0xffffffff
        );
    }
    if (bit < 32) unit.completed &= ~(1 << bit);
    else unit.extra![(bit >>> 5) - 1]! &= ~(1 << (bit & 31));
    pending.add(unit);
    queue.add(true);
  }

  function acquire(group: ScopeGroup, context: PluginContext) {
    const { text } = context;
    const variants = group.units.get(text);
    let unit = variants?.find((item) => sameInput(item.context, context));
    if (unit) {
      // Still live, including work in flight. No per-plugin lookups.
      if (unit.head) return unit;
      bytes -= history.get(unit)!;
      history.delete(unit);
      if (unit.findings) matched.add(unit);
      if (unit.settled) return unit;
    } else {
      unit = {
        context,
        group,
        completed: 0,
        remaining: 0,
        settled: !group.remote.length,
      };
      if (group.remote.length > 32)
        unit.extra = new Uint32Array(Math.ceil(group.remote.length / 32) - 1);
      if (group.local.length) {
        for (const { index, plugin, namespace } of group.local)
          save(
            unit,
            index,
            collectIssues(text, namespace, plugin.run(context))
          );
      }
      if (unit.findings) matched.add(unit);
      if (group.cache) {
        if (variants) variants.push(unit);
        else group.units.set(text, [unit]);
      }
    }
    unit.remaining = 0;
    for (let i = 0; i < group.remote.length; i++) {
      if (!complete(unit, i)) {
        group.remote[i]!.add();
        unit.remaining++;
      }
    }
    if (unit.remaining) group.pending.add(unit);
    return unit;
  }

  function forget(unit: Unit) {
    const { group, context } = unit;
    const variants = group.units.get(context.text)!;
    if (variants.length === 1) group.units.delete(context.text);
    else variants.splice(variants.indexOf(unit), 1);
  }

  function release(links: Occurrence[], discard?: true | ReadonlySet<Unit>) {
    for (const link of links) {
      const { unit } = link;
      if (link.previous) link.previous.next = link.next;
      else unit.head = link.next;
      if (link.next) link.next.previous = link.previous;
      if (unit.head) continue;
      if (unit.group.pending.delete(unit))
        for (const q of unit.group.remote) q.cancel(unit);
      matched.delete(unit);
      failed.delete(unit);
      unit.failures = undefined;
      if (!unit.group.cache) continue;
      if (!historyBytes || discard === true || discard?.has(unit)) {
        forget(unit);
        continue;
      }
      const size =
        192 +
        2 * JSON.stringify(unit.context).length +
        (unit.extra?.byteLength ?? 0) +
        (unit.findings?.reduce(
          (n, f) =>
            n +
            64 +
            2 * f.type.length +
            (f.data ? 2 * JSON.stringify(f.data).length : 0),
          0
        ) ?? 0);
      if (size > historyBytes) {
        forget(unit);
        continue;
      }
      bytes += size;
      history.set(unit, size);
      while (bytes > historyBytes) {
        const oldest = history.keys().next().value!;
        bytes -= history.get(oldest)!;
        history.delete(oldest);
        forget(oldest);
      }
    }
  }

  function attach(
    analysis: Analysis,
    block: BlockPosition,
    links: Occurrence[]
  ) {
    for (const [scope, byScope] of groups) {
      for (const { offset, context } of contexts(scope, analysis))
        for (const group of byScope) {
          const unit = acquire(group, context);
          // Keep duplicate positions linked for constant-time removal without
          // allocating a separate collection for every word.
          const link = { unit, block, offset, next: unit.head };
          if (unit.head) unit.head.previous = link;
          unit.head = link;
          links.push(link);
        }
    }
  }

  function append(
    issues: RankedIssue[],
    startOf: (block: BlockPosition) => number
  ) {
    for (const unit of matched)
      for (let link = unit.head; link; link = link.next) {
        const base = startOf(link.block) + link.offset;
        for (const issue of unit.findings!) issues.push(moveIssue(issue, base));
      }
  }

  function retryFailed() {
    if (!failed.size) return false;
    // restart clears each failure and rewinds just the affected plugin queue.
    // No other completed or active checks on this input need to run again.
    for (const unit of failed)
      for (const bit of unit.failures!.keys()) restart(unit, bit);
    scheduler.start();
    return true;
  }

  function failures() {
    const messages = new Map<string, string>();
    for (const unit of failed)
      for (const { plugin, message } of unit.failures!.values())
        messages.set(plugin, message);
    return Array.from(messages, ([plugin, message]) => ({ plugin, message }));
  }

  function dispose() {
    scheduler.dispose();
    for (const byScope of groups.values())
      for (const group of byScope) {
        group.units.clear();
        group.pending.clear();
      }
    history.clear();
    matched.clear();
    failed.clear();
  }

  return {
    prepareRefresh,
    attach,
    release,
    append,
    failures,
    retryFailed,
    dispose,
    start: scheduler.start,
    pending: scheduler.pending,
  };
}

export function moveIssue(issue: RankedIssue, base: number): RankedIssue {
  const { start, end } = issue.range;
  return { ...issue, range: { start: base + start, end: base + end } };
}

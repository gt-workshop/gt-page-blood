// What the browser did, from its own record: how long the page was busy, and how much of that the processor really
// worked for it. The second doesn't count the time in which other programs had the processor.
const PROMISES = 'BlinkScheduler_PerformMicrotaskCheckpoint';
const ms = (micro) => micro / 1000;

/** Records while `act` runs. Only one record can run in a browser at a time. */
export async function record(browser, act) {
  const devtools = await browser.newBrowserCDPSession();
  const events = [];
  devtools.on('Tracing.dataCollected', ({ value }) => events.push(...value));
  await devtools.send('Tracing.start', {
    transferMode: 'ReportEvents',
    traceConfig: {
      includedCategories: [
        'toplevel',
        'blink.user_timing',
        'disabled-by-default-memory-infra',
      ],
      // Only when somebody asks for it.
      memoryDumpConfig: {},
    },
  });
  const over = new Promise((resolve) =>
    devtools.once('Tracing.tracingComplete', resolve)
  );
  let result;
  try {
    result = await act(devtools);
  } finally {
    await devtools.send('Tracing.end');
    await over;
    await devtools.detach();
  }
  return { result, trace: new Trace(events) };
}

/** The pieces of work of one thread, each with what its promises did right after it. */
function pieces(events) {
  const found = [];
  let last;
  for (const event of events.sort((a, b) => a.ts - b.ts || b.dur - a.dur)) {
    // Inside of the one before it.
    if (last && event.ts < last.end) continue;
    const { name, ts, dur, tdur = 0 } = event;
    if (name === PROMISES && last && ts - last.end < 100) {
      last.end = ts + dur;
      last.spent += tdur;
    } else found.push((last = { start: ts, end: ts + dur, spent: tdur }));
  }
  return found;
}

export class Trace {
  #events;
  #threads = new Map();
  #pieces = new Map();

  constructor(events) {
    this.#events = events;
    for (const event of events) {
      const key = `${event.pid} ${event.tid}`;
      if (event.name === 'thread_name') this.#threads.set(key, event.args.name);
      else if (event.ph === 'X' && event.cat.includes('toplevel'))
        this.#pieces.getOrInsert(key, []).push(event);
    }
    for (const [key, all] of this.#pieces) this.#pieces.set(key, pieces(all));
  }

  /**
   * The last mark with a name. Pages set them with performance.mark, and the browser sets `navigationStart` when it goes
   * to an address. It does so for the empty page of a picture too, and that one has no address.
   */
  mark(name) {
    const found = this.#events.findLast(
      (event) =>
        event.name === name &&
        event.cat.includes('user_timing') &&
        event.args.data?.documentLoaderURL !== ''
    );
    if (!found) throw new Error(`The page never got as far as “${name}”`);
    return found;
  }

  /** The time between two marks. */
  between(from, to) {
    return ms(this.mark(to).ts - this.mark(from).ts);
  }

  /**
   * The work of the page between two marks, in milliseconds of the processor: on the thread that also draws and takes
   * the keys, on those of its workers, and the longest piece of the first, in which the page can't react.
   */
  work(from, to) {
    const { pid, tid, ts: end } = this.mark(to);
    const { ts: start } = this.mark(from);
    const all = { main: 0, workers: 0, longest: 0 };
    for (const [key, found] of this.#pieces) {
      const isMain = key === `${pid} ${tid}`;
      const isWorker =
        key.startsWith(`${pid} `) &&
        this.#threads.get(key)?.startsWith('DedicatedWorker');
      if (!isMain && !isWorker) continue;
      for (const piece of found) {
        const inside = Math.min(piece.end, end) - Math.max(piece.start, start);
        if (inside <= 0) continue;
        const spent = ms((piece.spent * inside) / (piece.end - piece.start));
        if (isWorker) all.workers += spent;
        else {
          all.main += spent;
          all.longest = Math.max(all.longest, spent);
        }
      }
    }
    return all;
  }

  /** The memory that only the process of the page has, in bytes, from the last time that somebody asked for it. */
  memory(pid) {
    const found = this.#events.findLast(
      (event) =>
        event.ph === 'v' &&
        event.pid === pid &&
        event.args.dumps?.process_totals
    );
    const { private_footprint_bytes: bytes } = found.args.dumps.process_totals;
    return Number.parseInt(bytes, 16);
  }
}

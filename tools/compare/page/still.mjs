// Runs in a page before anything else. It stops the clock, makes chance repeat and knows whether the page still
// has work to do. Time only passes when ../time.mjs says so, and then timers, frames and animations run in order.
// `without` is a selector for parts that are left out of the pictures.
export function still({ start, seed, without, endless = 700 }) {
  if (window.__still) return;
  const real = {
    Date,
    setTimeout: window.setTimeout.bind(window),
    frame: window.requestAnimationFrame.bind(window),
    getAnimations: Document.prototype.getAnimations,
  };
  // A page goes on where the page before it stopped. What that one left is taken away before anybody sees it.
  const LEFT = '(where time stopped)';
  let before;
  try {
    before = JSON.parse(sessionStorage.getItem(LEFT));
    sessionStorage.removeItem(LEFT);
  } catch {
    // A frame may have no storage.
  }
  if (before) start = before.epoch;
  let now = 0;
  let lastId = 0;
  let depth = 0;
  /** What waits for a time: timers and frames, by id. */
  const waiting = new Map();
  /** Work that takes real time, such as a request to the database. Time stands still until it's done. */
  let working = 0;
  /** Goes up whenever something happens, so that a quiet moment can be told from a busy one. */
  let happened = 0;

  // ---- Time
  const epoch = () => start + Math.floor(now);
  class StillDate extends real.Date {
    constructor(...args) {
      if (args.length) super(...args);
      else super(epoch());
    }
    static now() {
      return epoch();
    }
  }
  window.Date = new Proxy(StillDate, {
    // Date() without new is a text.
    apply: () => new StillDate().toString(),
  });
  StillDate.prototype.constructor = window.Date;
  const { Temporal } = window;
  if (Temporal) {
    const instant = () => Temporal.Instant.fromEpochMilliseconds(epoch());
    const zoned = (zone = Temporal.Now.timeZoneId()) =>
      instant().toZonedDateTimeISO(zone);
    Object.assign(Temporal.Now, {
      instant,
      zonedDateTimeISO: zoned,
      plainDateTimeISO: (zone) => zoned(zone).toPlainDateTime(),
      plainDateISO: (zone) => zoned(zone).toPlainDate(),
      plainTimeISO: (zone) => zoned(zone).toPlainTime(),
    });
  }
  Performance.prototype.now = () => now;
  Object.defineProperty(Performance.prototype, 'timeOrigin', {
    get: () => start,
  });
  Object.defineProperty(Event.prototype, 'timeStamp', { get: () => now });

  function wait(entry) {
    const id = ++lastId;
    happened++;
    waiting.set(id, { ...entry, id });
    return id;
  }
  const cancel = (id) => {
    waiting.delete(Number(id));
  };
  // Browsers let a chain of more than five short timers wait for at least 4 ms.
  const delayed = (ms, nesting) =>
    Math.max(nesting > 5 ? 4 : 0, Math.floor(Number(ms) || 0));
  window.setTimeout = (run, ms, ...args) =>
    wait({
      at: now + delayed(ms, depth + 1),
      run: () => run(...args),
      depth: depth + 1,
    });
  window.setInterval = (run, ms, ...args) => {
    const every = Math.max(1, delayed(ms, 0));
    return wait({ at: now + every, run: () => run(...args), every, depth: 0 });
  };
  window.clearTimeout = window.clearInterval = cancel;
  const FRAME = 1000 / 60;
  const nextFrame = () => (Math.floor(now / FRAME + 1e-6) + 1) * FRAME;
  window.requestAnimationFrame = (run) =>
    wait({ at: nextFrame(), run: () => run(now), isFrame: true, depth: 0 });
  window.cancelAnimationFrame = cancel;
  window.requestIdleCallback = (run) =>
    wait({
      at: now + 1,
      run: () => run({ didTimeout: false, timeRemaining: () => 50 }),
      depth: 0,
    });
  window.cancelIdleCallback = cancel;
  AbortSignal.timeout = (ms) => {
    const controller = new AbortController();
    window.setTimeout(
      () =>
        controller.abort(
          new DOMException('The operation timed out.', 'TimeoutError')
        ),
      ms
    );
    return controller.signal;
  };

  // ---- Chance
  function dice(state) {
    const roll = () => {
      state = (state + 0x6d2b79f5) | 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    return { roll, state: () => state };
  }
  // Frameworks roll Math.random for themselves, so the app's ids have numbers of their own.
  const common = dice(before?.common ?? seed);
  const secure = dice(before?.secure ?? seed + 1);
  Math.random = common.roll;
  addEventListener('pagehide', () => {
    if (window !== window.top) return;
    const left = {
      epoch: epoch(),
      common: common.state(),
      secure: secure.state(),
    };
    sessionStorage.setItem(LEFT, JSON.stringify(left));
  });
  Crypto.prototype.getRandomValues = (array) => {
    const bytes = new Uint8Array(
      array.buffer,
      array.byteOffset,
      array.byteLength
    );
    for (let i = 0; i < bytes.length; i++)
      bytes[i] = Math.floor(secure.roll() * 256);
    // An id begins with the time. So the name that a new branch gets from it is the same in both versions, even if
    // one of them has made more ids before.
    if (bytes.length === 16)
      for (let i = 0; i < 6; i++) bytes[i] = epoch() / 256 ** (5 - i);
    return array;
  };
  Crypto.prototype.randomUUID = () => {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0'));
    return [4, 6, 8, 10, 16]
      .map((end, i) => hex.slice([0, 4, 6, 8, 10][i], end).join(''))
      .join('-');
  };

  // ---- Work that takes real time
  function busy() {
    let open = true;
    working++;
    happened++;
    return () => {
      if (!open) return;
      open = false;
      working--;
      happened++;
    };
  }
  /** Counts the promises that a method gives back as work. */
  function watch(owner, name) {
    const method = owner?.[name];
    if (!method) return;
    owner[name] = function (...args) {
      const result = method.apply(this, args);
      if (typeof result?.then === 'function') {
        const done = busy();
        result.then(done, done);
      }
      return result;
    };
  }
  for (const name of ['text', 'arrayBuffer', 'bytes'])
    watch(Blob.prototype, name);
  for (const name of ['text', 'json', 'arrayBuffer', 'blob', 'bytes'])
    watch(Response.prototype, name);
  if (window.Clipboard)
    for (const name of ['read', 'readText', 'write', 'writeText'])
      watch(Clipboard.prototype, name);
  if (window.SubtleCrypto)
    for (const name of [
      'encrypt',
      'decrypt',
      'digest',
      'importKey',
      'generateKey',
      'deriveKey',
      'exportKey',
    ])
      watch(SubtleCrypto.prototype, name);
  // The browser only calls a request finished when the page has read all of the answer. Some look at nothing but the
  // status, so read a copy for them.
  const { fetch } = window;
  window.fetch = async (...args) => {
    const answer = await fetch(...args);
    void answer
      .clone()
      .arrayBuffer()
      .catch(() => {});
    return answer;
  };
  watch(HTMLImageElement.prototype, 'decode');
  watch(window, 'createImageBitmap');
  for (const name of [
    'compile',
    'instantiate',
    'compileStreaming',
    'instantiateStreaming',
  ])
    watch(WebAssembly, name);
  const open = IDBFactory.prototype.open;
  IDBFactory.prototype.open = function (...args) {
    const request = open.apply(this, args);
    const done = busy();
    request.addEventListener('success', done);
    request.addEventListener('error', done);
    return request;
  };
  const transaction = IDBDatabase.prototype.transaction;
  IDBDatabase.prototype.transaction = function (...args) {
    const tx = transaction.apply(this, args);
    const done = busy();
    for (const type of ['complete', 'abort', 'error'])
      tx.addEventListener(type, done);
    return tx;
  };
  const read = FileReader.prototype.readAsDataURL;
  FileReader.prototype.readAsDataURL = function (blob) {
    this.addEventListener('loadend', busy(), { once: true });
    return read.call(this, blob);
  };

  // A person picks files in a window of the system, and ../person.mjs does it for them. A field that isn't in the
  // page is only clicked by a script.
  function asks(field) {
    const done = busy();
    for (const type of ['change', 'cancel'])
      field.addEventListener(type, done, { once: true });
  }
  const isForFiles = (target) => target.matches?.('input[type="file"]');
  addEventListener('click', ({ target }) => {
    if (isForFiles(target)) asks(target);
  });
  const { click } = HTMLElement.prototype;
  HTMLElement.prototype.click = function () {
    if (isForFiles(this) && !this.isConnected) asks(this);
    click.call(this);
  };

  const { Worker } = window;
  window.Worker = class extends Worker {
    constructor(...args) {
      super(...args);
      this.addEventListener('message', () => happened++);
    }
    postMessage(...args) {
      happened++;
      super.postMessage(...args);
    }
  };

  // ---- Smooth scrolling runs on the real clock, so arrive at once.
  const arrive = (options) =>
    options && typeof options === 'object' && options.behavior === 'smooth'
      ? { ...options, behavior: 'instant' }
      : options;
  for (const owner of [Element.prototype, window])
    for (const name of ['scrollTo', 'scroll', 'scrollBy', 'scrollIntoView']) {
      const method = owner[name];
      if (!method) continue;
      owner[name] = function (...args) {
        return method.apply(this, args.length === 1 ? [arrive(args[0])] : args);
      };
    }

  // ---- Whether the clipboard may have changed since someone asked. It hasn't when the page doesn't let somebody copy.
  const copied = () => (window.__still.copied = true);
  for (const type of ['copy', 'cut'])
    addEventListener(type, (event) => {
      const isStopped =
        event.defaultPrevented && !event.clipboardData.types.length;
      if (!isStopped) copied();
    });
  if (window.Clipboard)
    for (const name of ['write', 'writeText']) {
      const write = Clipboard.prototype[name];
      Clipboard.prototype[name] = function (...args) {
        copied();
        return write.apply(this, args);
      };
    }

  // ---- A page in the browser beside the app may close itself. It stays, so that there is something to see.
  window.close = () => void window.__still.hints.push('the page closes itself');

  // ---- The browser draws a hint at a field with a wrong value by itself, outside of the page and on the real clock.
  // The page only decides on its text, so note that, and don't let the hint be drawn.
  let onlyChecks = false;
  let hinted = false;
  const fields = [
    HTMLFormElement,
    HTMLInputElement,
    HTMLSelectElement,
    HTMLTextAreaElement,
  ];
  for (const { prototype } of fields) {
    const check = prototype.checkValidity;
    prototype.checkValidity = function () {
      onlyChecks = true;
      try {
        return check.call(this);
      } finally {
        onlyChecks = false;
      }
    };
  }
  addEventListener(
    'invalid',
    (event) => {
      event.preventDefault();
      // Only the first field of a form gets a hint, and the focus.
      if (onlyChecks || hinted) return;
      hinted = true;
      real.setTimeout(() => (hinted = false));
      const { target } = event;
      const name = target.ariaLabel || target.labels?.[0]?.textContent;
      window.__still.hints.push(
        `hint at ${JSON.stringify(name)}: ${target.validationMessage}`
      );
      target.focus();
    },
    true
  );

  // ---- The caret doesn't blink, and stays visible. A tap leaves no highlight, which fades on the real clock. The list
  // of a select opens without its fade, because the browser has that animation for itself and would stand still in its
  // first moment. Parts that are left out can't be seen, but keep their place.
  function steady() {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(
      `*, ::before, ::after {
        caret-animation: manual !important;
        -webkit-tap-highlight-color: transparent !important;
      }
      select::picker(select) { transition: none !important; }
      ${without ? `${without} { opacity: 0 !important; }` : ''}`
    );
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  }
  steady();

  new MutationObserver(() => happened++).observe(document, {
    subtree: true,
    childList: true,
    attributes: true,
    characterData: true,
  });

  // ---- What ../time.mjs asks for
  const channel = new MessageChannel();
  let answered = [];
  channel.port1.onmessage = () => {
    const list = answered;
    answered = [];
    for (const answer of list) answer();
  };
  const turn = () =>
    new Promise((resolve) => {
      answered.push(resolve);
      channel.port2.postMessage(0);
    });
  // A page that isn't shown gets no frames, so don't wait for one forever.
  const shown = () =>
    new Promise((resolve) => {
      real.frame(resolve);
      real.setTimeout(resolve, 100);
    });
  const left = (animation) => {
    const end = animation.effect?.getComputedTiming().endTime ?? Infinity;
    return (end - (animation.currentTime ?? 0)) / animation.playbackRate;
  };
  /**
   * The animations that time moves. How far one has come that never ends only says since when its element has been
   * there. The original makes such elements again with every grade, and the new version keeps them, so these stand still
   * at `endless` milliseconds.
   */
  const animations = () =>
    real.getAnimations.call(document).filter((animation) => {
      if (animation.playState !== 'running' || animation.playbackRate <= 0)
        return false;
      const ends = left(animation) < Infinity;
      if (!ends) animation.currentTime = endless;
      return ends;
    });

  /** How much had happened when the page was last drawn. */
  let drawn;
  /**
   * Waits until the page has nothing to do at this moment, and says how much has happened so far. It has to be drawn
   * once for this. If `again`, the same moment goes on, and it's only drawn once more if something happened.
   */
  async function calm(again) {
    if (!again) drawn = undefined;
    for (;;) {
      const before = happened;
      await turn();
      await turn();
      if (working || document.readyState === 'loading')
        await new Promise((resolve) => real.setTimeout(resolve, 1));
      else if (happened === before) {
        // Observers, animation events and scroll events need the page to be drawn.
        if (drawn === happened) return happened;
        drawn = happened;
        animations();
        await shown();
      }
    }
  }

  /** Lets time pass until something is due, at most until `until`. Says whether there may be more. */
  function pass(until) {
    const end = Math.max(now, until - start);
    const moving = animations();
    let next = end;
    for (const { at } of waiting.values()) if (at < next) next = at;
    for (const animation of moving) {
      const ends = now + left(animation);
      if (ends < next) next = ends;
    }
    const by = Math.max(0, next - now);
    now += by;
    for (const animation of moving) {
      const ends = left(animation) <= by + 1e-6;
      animation.currentTime += by * animation.playbackRate;
      if (ends) animation.finish();
    }
    const due = [...waiting.values()]
      .filter(({ at }) => at <= now)
      .sort((a, b) => a.at - b.at || a.id - b.id);
    const first = due[0];
    if (!first) return now < end;
    // All callbacks of one frame run together. A timer runs alone, as a browser does it.
    const batch = first.isFrame
      ? due.filter((entry) => entry.isFrame)
      : [first];
    for (const entry of batch) waiting.delete(entry.id);
    for (const entry of batch) {
      depth = entry.depth;
      if (entry.every)
        waiting.set(entry.id, { ...entry, at: now + entry.every });
      try {
        entry.run();
      } catch (error) {
        reportError(error);
      }
    }
    depth = 0;
    return true;
  }

  /** The clock goes on without anything that is due, as while a computer sleeps. */
  function skip(ms) {
    for (const animation of animations()) {
      const ends = left(animation) <= ms;
      animation.currentTime += ms * animation.playbackRate;
      if (ends) animation.finish();
    }
    now += ms;
  }

  Object.defineProperty(window, '__still', {
    value: {
      calm,
      pass,
      skip,
      time: () => start + now,
      copied: false,
      hints: [],
    },
  });
}

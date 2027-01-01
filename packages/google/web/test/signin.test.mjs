// Signing in with Google's scripts, which are made up here, and the page in the browser that signs a person in for the
// app on their computer, against the original's own side of that.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGoogleBridge } from '../../../../apps/page/src/library/googleBridge.server.ts';
import { build } from '../../../../tools/bloodjs/test/build.mjs';

const { fast } = await build(
  String.raw`
fn name(why: google.Trouble) -> str { "$why".replace("Trouble.", "") }
pub struct Given { token: str, until: f64, file: str, trouble: str }
fn given(grant: google.Grant) -> Given {
    let token = if grant.token is .Some(t) { t.reveal() } else { "" }
    let until = if grant.token is .Some(t) { t.until } else { 0.0 }
    Given { token, until, file: grant.file.clone() ?? "", trouble: if grant.trouble is .Some(why) { name(why) } else { "" } }
}
fn names(is_whole: bool) -> google.Config { google.Config { client: "client", project: if is_whole { "123" } else { "" }, key: "public-key" } }

pub fn prepare(is_whole: bool) -> str needs { std.tasks.Tasks } {
    provide { google.web.InPage(names(is_whole)) } { match try google.SignIn.prepare() { .Ok(()) => "", .Err(why) => name(why) } }
}
/// Signs in, or uses a token that is still good.
pub fn ask(is_whole: bool, pick: bool, only: Option<str>, token: str, until: f64) -> Given needs { std.tasks.Tasks } {
    let old: Option<google.Token> = if token.is_empty() { .None } else { .Some(google.Token.new(token, until)) }
    provide { google.web.InPage(names(is_whole)) } { given(google.SignIn.ask(google.Task { pick, only: only.clone(), token: old })) }
}
pub fn revoke(token: str) -> bool needs { std.tasks.Tasks } {
    provide { google.web.InPage(names(true)) } { (try google.SignIn.revoke(google.Token.new(token, 0.0))) is .Ok(()) }
}
/// A token as anything that writes values sees it.
pub fn hidden(token: str) -> str { js.to_json(google.Token.new(token, 5.0)) }

// The page for the app.

pub struct Shown { stage: str, title: str, text: str, is_open: bool }
fn shown(e: google.web.Errand) -> Shown {
    let title = match e.stage { .Done(end) => end.title(), _ => "" }
    let text = match e.stage { .Done(.Failed { why, .. }) => why.text(), _ => "" }
    let stage = match e.stage { .Asking => "asking", .Opening => "opening", .Blocked => "blocked", .Done(_) => "done" }
    Shown { stage, title, text, is_open: e.is_open }
}
pub struct Step { errand: google.web.Errand, job: Option<google.web.ErrandJob>, closes: bool, shown: Shown }
pub fn start() -> Step {
    let (errand, job) = google.web.start_errand()
    Step { shown: shown(errand), errand, job: .Some(job), closes: false }
}
pub fn step(move errand: google.web.Errand, move msg: google.web.ErrandMsg) -> Step {
    let (job, closes) = errand.on(move msg)
    Step { shown: shown(errand), errand, job, closes }
}
pub fn work(move job: google.web.ErrandJob) -> google.web.ErrandMsg needs { std.tasks.Tasks } {
    provide { js.Clock, google.web.InPage(names(true)) } { google.web.perform_errand(move job) }
}`,
  ['chars', 'host', 'json', 'texts', 'urls', 'google', 'google.web']
);

const MIME = 'application/vnd.google-apps.document';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const given = { access_token: 'temporary', expires_in: '3600' };

/** Google's scripts as a page has them once they are loaded. */
function google(t, { files } = {}) {
  const asked = [];
  let answer = ({ callback }) => callback(given);
  const oauth2 = {
    initTokenClient: (options) => ({
      requestAccessToken() {
        asked.push(options);
        answer(options);
      },
    }),
    hasGrantedAllScopes: () => true,
    revoke: (_token, done) => done({ successful: true }),
  };
  globalThis.google = { accounts: { oauth2 }, picker: files };
  t.after(() => {
    delete globalThis.google;
    delete globalThis.gapi;
  });
  return { asked, oauth2, answers: (next) => (answer = next) };
}

/** The window with a person's documents. `choose` says what they do there. */
function picker(choose) {
  const Action = { PICKED: 'picked', CANCEL: 'cancel', ERROR: 'error' };
  const settings = [];
  const closed = { count: 0 };
  const note = (name) =>
    function (value) {
      settings.push([name, value]);
      return this;
    };
  class DocsView {
    setMimeTypes = note('type');
    setFileIds = note('only');
  }
  class PickerBuilder {
    addView() {
      return this;
    }
    setAppId = note('project');
    setDeveloperKey = note('key');
    setOAuthToken = note('token');
    setCallback(callback) {
      this.callback = callback;
      return this;
    }
    build() {
      return {
        dispose: () => (closed.count += 1),
        setVisible: () => choose(this.callback, Action),
      };
    }
  }
  return { files: { Action, DocsView, PickerBuilder }, settings, closed };
}
const pickFile =
  (id, mimeType = MIME) =>
  (callback, Action) => {
    callback({ action: 'loaded' });
    callback({ action: Action.PICKED, docs: [{ id, mimeType }] });
  };
const nothing = { token: '', until: 0, file: '', trouble: '' };

test('access is for chosen files only, and nothing shows the token', async (t) => {
  const { asked, oauth2 } = google(t);
  const start = Date.now();
  const grant = await fast.ask(true, false, undefined, '', 0);
  assert.equal(grant.token, 'temporary');
  assert.ok(
    grant.until >= start + 3600000 && grant.until <= Date.now() + 3600001
  );
  const { client_id, scope, prompt, include_granted_scopes } = asked[0];
  assert.deepEqual(
    [client_id, scope, prompt, include_granted_scopes],
    ['client', SCOPE, 'select_account', false]
  );
  assert.equal(fast.hidden('temporary'), '{"until":5}');
  assert.equal(
    (await fast.ask(false, false, undefined, '', 0)).trouble,
    'Setup'
  );
  assert.equal(await fast.prepare(false), 'Setup');
  assert.equal(await fast.prepare(true), '');
  oauth2.hasGrantedAllScopes = () => false;
  assert.deepEqual(await fast.ask(true, false, undefined, '', 0), {
    ...nothing,
    trouble: 'Auth',
  });
  assert.equal(asked.length, 2);
});

test('the window opens while the page still handles the click', async (t) => {
  const { asked, answers } = google(t);
  answers(({ error_callback }) =>
    error_callback({ type: 'popup_failed_to_open' })
  );
  const first = fast.ask(true, false, undefined, '', 0);
  assert.equal(asked.length, 1);
  assert.deepEqual(await first, { ...nothing, trouble: 'Popup' });
  answers(({ callback }) => callback(given));
  const second = fast.ask(true, false, undefined, '', 0);
  assert.equal(asked.length, 2);
  assert.equal((await second).token, 'temporary');
});

test('closing the window is no trouble, and anything else is', async (t) => {
  const { answers } = google(t, picker(pickFile('a')));
  answers(({ error_callback }) => error_callback({ type: 'popup_closed' }));
  assert.deepEqual(await fast.ask(true, true, undefined, '', 0), nothing);
  for (const wrong of [
    ({ error_callback }) => error_callback({ type: 'unknown' }),
    ({ callback }) => callback({ error: 'access_denied' }),
    ({ callback }) => callback({ ...given, access_token: '' }),
    ({ callback }) => callback({ ...given, expires_in: 'soon' }),
    ({ callback }) => callback({ ...given, expires_in: 0 }),
    () => {
      throw new Error('private detail');
    },
  ]) {
    answers(wrong);
    assert.deepEqual(await fast.ask(true, true, undefined, '', 0), {
      ...nothing,
      trouble: 'Auth',
    });
  }
});

test('one click signs in and shows the documents, and access is used again', async (t) => {
  const files = picker(pickFile('example_doc-1'));
  const { asked } = google(t, files);
  const first = await fast.ask(true, true, undefined, '', 0);
  assert.equal(first.file, 'example_doc-1');
  assert.deepEqual(files.settings, [
    ['type', MIME],
    ['project', '123'],
    ['key', 'public-key'],
    ['token', 'temporary'],
  ]);
  files.settings.length = 0;
  const again = await fast.ask(
    true,
    true,
    'example_doc-1',
    first.token,
    first.until
  );
  assert.deepEqual(again, first);
  assert.deepEqual(files.settings.slice(0, 2), [
    ['type', MIME],
    ['only', 'example_doc-1'],
  ]);
  assert.equal(asked.length, 1);
  await fast.ask(true, true, undefined, 'old', Date.now() - 1);
  assert.equal(asked.length, 2);
  assert.equal(files.closed.count, 3);
});

test('what the window with the documents can end with', async (t) => {
  const cases = [
    [
      (callback, Action) => callback({ action: Action.CANCEL }),
      { file: '', trouble: '' },
    ],
    [
      (callback, Action) => callback({ action: Action.ERROR }),
      { file: '', trouble: 'Load' },
    ],
    [
      (callback, Action) => callback({ action: Action.PICKED }),
      { file: '', trouble: 'File' },
    ],
    [pickFile('a', 'text/plain'), { file: '', trouble: 'File' }],
    [pickFile('../a'), { file: '', trouble: 'File' }],
    [
      () => {
        throw new Error('private detail');
      },
      { file: '', trouble: 'Load' },
    ],
  ];
  for (const [choose, { file, trouble }] of cases) {
    google(t, picker(choose));
    const grant = await fast.ask(true, true, undefined, '', 0);
    assert.deepEqual(
      [grant.token, grant.file, grant.trouble],
      ['temporary', file, trouble]
    );
  }
});

test('access that ends while the documents are shown', async (t) => {
  google(
    t,
    picker((...page) => setTimeout(() => pickFile('a')(...page), 60))
  );
  assert.equal(
    (await fast.ask(true, true, undefined, 'short', Date.now() + 30)).trouble,
    'Expired'
  );
});

test('giving access back', async (t) => {
  const { oauth2 } = google(t);
  const revoked = [];
  oauth2.revoke = (token, done) =>
    done({ successful: revoked.push(token) === 1 });
  assert.equal(await fast.revoke('temporary'), true);
  assert.equal(await fast.revoke('other'), false);
  assert.deepEqual(revoked, ['temporary', 'other']);
  delete globalThis.google;
  assert.equal(await fast.revoke('temporary'), false);
});

// The page for the app.

const APP = 'http://127.0.0.1:9465';

/** The app waits for a person's browser. Gives the page's address and what the app gets in the end. */
async function invite(task) {
  let opened;
  const address = new Promise((resolve) => (opened = resolve));
  const bridge = createGoogleBridge(async (url) => opened(url));
  const answer = bridge.app(
    new Request('gtpage://app/google/authorize', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(task),
    })
  );
  return { bridge, url: new URL(await address), answer };
}

/** A browser that shows the page at this address. */
function open(t, bridge, url, { top = true } = {}) {
  const page = { url, history: [], sent: [] };
  const globals = {
    location: {
      get hash() {
        return page.url.hash;
      },
      pathname: url.pathname,
      origin: url.origin,
    },
    history: {
      replaceState(_state, _title, path) {
        page.url = new URL(path, url);
        page.history.push(page.url.href);
      },
    },
  };
  globals.window = {
    get top() {
      return top ? this : {};
    },
    get self() {
      return this;
    },
  };
  for (const [name, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, name, { value, configurable: true });
    t.after(() => delete globalThis[name]);
  }
  t.mock.method(globalThis, 'fetch', async (path, { headers, ...init }) => {
    page.sent.push([path, init]);
    return bridge.browser(
      new Request(new URL(path, url), {
        ...init,
        headers: { ...headers, host: url.host, origin: url.origin },
      })
    );
  });
  return page;
}

/** Runs the page, where `act` is what the person does each time that it stands still. */
async function run(act = () => undefined) {
  let now = fast.start();
  const shown = [now.shown];
  const go = (msg) => {
    now = fast.step(now.errand, msg);
    shown.push(now.shown);
  };
  for (;;) {
    if (now.job) go(await fast.work(now.job));
    else {
      const msg = act(now.shown);
      if (!msg) return shown;
      go(msg);
    }
  }
}
const stages = (shown) => shown.map(({ stage, title }) => title || stage);

test('the page signs a person in and hands the access to the app, sealed', async (t) => {
  const { bridge, url, answer } = await invite({ pick: false });
  const page = open(t, bridge, url);
  google(t);
  assert.deepEqual(stages(await run()), [
    'asking',
    'opening',
    'opening',
    'Google Docs connected',
  ]);
  const { session } = await (await answer).json();
  assert.equal(session.value, 'temporary');
  assert.deepEqual(page.history, [`${APP}/google.html`]);
  const [[claim, { headers: _, ...options }], [finish, { body }]] = page.sent;
  assert.deepEqual([claim, finish], ['/google/claim', '/google/finish']);
  assert.deepEqual(options, {
    method: 'POST',
    body: JSON.stringify({ claim: url.hash.slice(1) }),
    keepalive: true,
    redirect: 'error',
    cache: 'no-store',
    credentials: 'omit',
  });
  assert.doesNotMatch(body, /temporary/);
});

test('the page shows the documents that the app asks for', async (t) => {
  const session = { value: 'kept', expires: Date.now() + 3600000 };
  const { bridge, url, answer } = await invite({
    pick: true,
    id: 'linked',
    session,
  });
  open(t, bridge, url);
  const files = picker(pickFile('linked'));
  const { asked } = google(t, files);
  assert.equal(stages(await run()).at(-1), 'Document selected');
  assert.deepEqual(await (await answer).json(), { id: 'linked', session });
  assert.ok(
    files.settings.some(
      ([name, value]) => name === 'only' && value === 'linked'
    )
  );
  assert.equal(asked.length, 0);
});

test('closing the documents keeps the access', async (t) => {
  const { bridge, url, answer } = await invite({ pick: true });
  open(t, bridge, url);
  google(
    t,
    picker((callback, Action) => callback({ action: Action.CANCEL }))
  );
  assert.equal(stages(await run()).at(-1), 'No document selected');
  const { id, session } = await (await answer).json();
  assert.deepEqual([id, session.value], [undefined, 'temporary']);
});

test('a browser that wants a click first, and a person who cancels', async (t) => {
  const { bridge, url, answer } = await invite({ pick: false });
  open(t, bridge, url);
  const { asked, answers } = google(t);
  answers(({ error_callback }) =>
    error_callback({ type: 'popup_failed_to_open' })
  );
  const shown = await run(
    ({ stage }) => stage === 'blocked' && (asked.length < 3 ? 'Retry' : 'Leave')
  );
  assert.deepEqual(stages(shown), [
    'asking',
    'opening',
    'blocked',
    'opening',
    'blocked',
    'opening',
    'blocked',
    'blocked',
    'Sign-in cancelled',
  ]);
  assert.deepEqual(
    shown.map((s) => s.is_open ?? s.isOpen),
    [false, true, true, true, true, true, true, false, false]
  );
  assert.deepEqual(await (await answer).json(), {});
});

test('a page that closes still tells the app, at once', async (t) => {
  const { bridge, url, answer } = await invite({ pick: false });
  const page = open(t, bridge, url);
  let close;
  google(t).answers(
    ({ error_callback }) =>
      (close = () => error_callback({ type: 'popup_closed' }))
  );
  let now = fast.start();
  now = fast.step(now.errand, await fast.work(now.job));
  const window = fast.work(now.job);
  now = fast.step(now.errand, 'Leave');
  assert.equal(now.closes, true);
  void fast.work(now.job);
  // Nothing may wait before this request, because the page is gone right after.
  assert.equal(page.sent.length, 2);
  assert.deepEqual(await (await answer).json(), {});
  close();
  const late = fast.step(now.errand, await window);
  assert.equal(late.job, undefined);
  assert.deepEqual(late.shown, now.shown);
});

test('what goes wrong in the browser', async (t) => {
  const cases = [
    [
      { pick: false },
      ({ callback }) => callback({ error: 'x' }),
      undefined,
      'auth',
      'Google Docs didn’t connect',
      'Google sign-in didn’t finish. Try connecting Google Docs again.',
    ],
    [
      { pick: true },
      undefined,
      (callback, Action) => callback({ action: Action.ERROR }),
      'load',
      'Google Docs didn’t connect',
      'Google sign-in or the file picker didn’t load. Check your connection and reconnect Google.',
    ],
    [
      { pick: true, session: { value: 'kept', expires: Date.now() + 1000 } },
      undefined,
      pickFile('a', 'text/plain'),
      'file',
      'Couldn’t select a document',
      'GT Page can’t open this file as a Google Doc. Choose a Google Docs file in Google Drive.',
    ],
  ];
  for (const [task, sign, choose, failure, title, text] of cases) {
    const { bridge, url, answer } = await invite(task);
    open(t, bridge, url);
    const { answers } = google(t, picker(choose ?? (() => {})));
    if (sign) answers(sign);
    const last = (await run()).at(-1);
    assert.deepEqual([last.title, last.text], [title, text]);
    assert.deepEqual(await (await answer).json(), { failure });
  }
});

test('a page that the app did not open, or that is inside another one', async (t) => {
  const { bridge, url } = await invite({ pick: false });
  google(t);
  const wrong = [
    [new URL('/google.html#' + 'a'.repeat(64), APP), {}, 1],
    [new URL('/google.html#short', APP), {}, 0],
    [new URL('/google.html#' + 'G'.repeat(64), APP), {}, 0],
    [new URL('/google.html', APP), {}, 0],
    [new URL(url.pathname + url.hash, 'http://localhost:9465'), {}, 0],
    [url, { top: false }, 0],
  ];
  for (const [address, how, asked] of wrong) {
    const page = open(t, bridge, address, how);
    assert.deepEqual(stages(await run()), [
      'asking',
      'Google Docs didn’t connect',
    ]);
    assert.equal(page.sent.length, asked);
  }
  open(t, bridge, url);
  assert.equal(stages(await run()).at(-1), 'Google Docs connected');
  bridge.close();
});

// The original's hook for links, in a page where things happen to it one after another.
import { act, createElement, useReducer } from 'react';
import { createRoot } from 'react-dom/client';
import { UserError } from '../../../../apps/page/src/editor/locale.ts';
import { githubErrors } from '../../../../apps/page/src/library/errors.ts';
import { useDocumentLinks } from '../../../../apps/page/src/workspace/useDocumentLinks.ts';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

/** What there is around the hook: documents, one of which is open, and links that open when a step says so. */
class World {
  docs = [
    { id: 'a', source: '' },
    { id: 'b', source: 'https://example.org/b.md' },
  ];
  active = '';
  isBusy = false;
  isFixed = false;
  calls = [];
  stopped = [];

  doc = () => this.docs.find(({ id }) => id === this.active);
  has = (id) => this.docs.some((d) => d.id === id);
  /** Changes the open document, which gives the original another object. */
  change(part) {
    if (!this.doc()) return;
    this.docs = this.docs.map((d) =>
      d.id === this.active ? { ...d, ...part } : d
    );
  }

  /** Begins to open a link, or to go on with one. */
  begin(what, url, signal) {
    this.calls.push(`${what} ${url}`);
    return new Promise((done, fail) => {
      const job = (this.running = { url, done, fail });
      signal.addEventListener('abort', () => {
        if (this.running !== job) return;
        this.calls.push('stop');
        this.stopped.push(job);
        this.running = undefined;
      });
    });
  }
  link(text) {
    if (text.includes('none')) return;
    return {
      url: text,
      loading: `Opening ${text}`,
      discover: text.includes('guess'),
      open: ({ signal }) => this.begin('open', text, signal),
    };
  }
  integrations = {
    resolve: (text) => this.link(text),
    follow: (_, href) => this.link(href.split('#')[0]),
    current: ({ source }) => (source ? { url: source } : undefined),
  };
  prompt(title, url, covered) {
    const texts = { message: '', label: '', pending: '', view: '' };
    const proceed = (signal) => this.begin('proceed', url, signal);
    return { kind: 'prompt', title, ...texts, covered, proceed };
  }

  show = (id) => {
    this.calls.push(`show ${id}`);
    if (this.has(id)) this.active = id;
    this.render();
  };
  add = (doc) => {
    this.calls.push(`add ${doc.id}`);
    this.docs = [doc, ...this.docs];
    this.active = doc.id;
    this.render();
  };
  showLive = () => this.calls.push('live');
  showHeading = ({ id }, hash) => this.calls.push(`heading ${id}${hash}`);
  replaceAddress = async (href) => {
    this.calls.push(`address ${href}`);
    if (this.isFixed) throw new Error('fixed');
    history.replaceState(null, '', href);
  };
}

function Page({ world }) {
  [, world.render] = useReducer((n) => n + 1, 0);
  world.links = useDocumentLinks(
    world.integrations,
    world.docs,
    world.doc(),
    world.isBusy,
    world.show,
    world.add,
    world.showLive,
    world.showHeading,
    world.replaceAddress
  );
}

/** One thing that happens. What can't happen now does nothing. */
function take(world, [name, what]) {
  const { links, running } = world;
  const settle = (answer) => {
    if (!running) return;
    world.running = undefined;
    answer(running);
  };
  const steps = {
    ready: () => (world.active ||= 'a'),
    open: () => world.active && world.has(what) && (world.active = what),
    edit: () => world.change({}),
    source: () => world.change({ source: what }),
    busy: () => (world.isBusy = what === 'true'),
    fixed: () => (world.isFixed = what === 'true'),
    paste() {
      const put = () => world.calls.push(`put ${what}`);
      if (!links.onPasteUrl(what, put) && world.link(what)) put();
    },
    follow: () => links.onOpenLink?.(what),
    known: () => settle(({ done }) => done({ kind: 'resume', id: what })),
    new() {
      // No two documents have the same id.
      if (world.has(what)) return;
      const doc = { id: what, source: `https://example.org/${what}.md` };
      settle(({ done }) => done({ kind: 'draft', doc }));
    },
    live: () => settle(({ done }) => done({ kind: 'live' })),
    ask: () => settle(({ done, url }) => done(world.prompt(what, url))),
    cover: () => settle(({ done, url }) => done(world.prompt(what, url, true))),
    refuse: () => settle(({ fail }) => fail(new UserError(what))),
    lock: () => settle(({ fail }) => fail(new UserError(githubErrors.missing))),
    late: () => world.stopped.shift()?.done({ kind: 'resume', id: what }),
    agree: () => links.prompt && !links.prompt.busy && links.prompt.proceed(),
    cancel: () => links.cancel(),
    // Nobody signs in to open a link while another one opens.
    retry: () => links.loading || links.starting || links.retryGitHub(),
    dismiss: () => links.dismiss(),
  };
  steps[name]();
  world.render();
}

/** Starts at an address of this page, takes the steps and says what there was to see after each. */
export async function replay(address, steps) {
  history.replaceState(null, '', address);
  const world = new World();
  const root = createRoot(document.createElement('div'));
  await act(() => root.render(createElement(Page, { world })));
  const seen = [];
  for (const step of steps) {
    await act(async () => take(world, step));
    const { loading, starting, prompt, error } = world.links;
    seen.push({
      calls: world.calls.splice(0),
      loading: loading ?? '',
      isStarting: starting,
      prompt: prompt
        ? [prompt.title, prompt.url, !!prompt.busy, prompt.error ?? ''].join()
        : '',
      problem: error,
      needsAccount: error === githubErrors.missing,
      active: world.active,
    });
  }
  await act(() => root.unmount());
  return seen;
}
export const missing = githubErrors.missing;

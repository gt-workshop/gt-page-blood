// What a person can do with Google Docs in GT Page. Each deed looks at what the original shows, and gives what to do there
// with what to tell ours, or nothing when it can't be done now.
import { schema } from '../../doc/test/original.mjs';
import { randomRange } from '../../doc/test/random.mjs';
import { document, Event, type, window } from './browser.mjs';
import { originals } from './theirs.mjs';
import { isWhole } from './world.mjs';
import { randomEdits, TYPING } from './edits.mjs';

const { commentSelection } = originals.linked;
const click = (node, tell) =>
  node && {
    name: node.getAttribute('aria-label') ?? node.textContent,
    act: () => node.click(),
    tell,
  };
/** What a control says, without the signs in it. */
const label = (node) => node.getAttribute('aria-label') ?? node.textContent;
/** One of the controls of a part that `tells` has something for, by what it says. */
function byLabel(c, desk, part, tells) {
  const all = desk
    .controls(part)
    .filter((node) =>
      Object.keys(tells).some((name) => label(node).startsWith(name))
    );
  const node = c.pick(all.filter((own) => !isKept(c, own)));
  const name =
    node && Object.keys(tells).find((own) => label(node).startsWith(own));
  return click(node, tells[name]);
}

/** The draft as ours knows it, for what the original writes now. */
function draftOf(draft) {
  if (!draft) return undefined;
  const { kind, text, quote, anchor, thread, reply } = draft;
  const place = anchor && {
    revision: anchor.revision,
    range: {
      tabId: anchor.range.tabId,
      startIndex: anchor.range.startIndex,
      endIndex: anchor.range.endIndex,
    },
  };
  const aim =
    kind === 'create'
      ? { $: 'Comment', quote: quote ?? '', place }
      : kind === 'reply'
        ? { $: 'Reply', _0: thread }
        : { $: 'Edit', _0: { thread, reply } };
  return { text, aim };
}
/** Something that changes the draft. Ours gets what it is then. */
const write = (desk, name, act) => ({
  name,
  act,
  tell: () => ({
    $: 'Comments',
    _0: { $: 'Write', _0: draftOf(desk.google.discussion.snapshot().draft) },
  }),
});
const comments = (what) => ({ $: 'Comments', _0: what });
const ui = (node) => node && { name: label(node), act: () => node.click() };

/** A control of a comment or a reply. */
function onPost(desk, node, post) {
  const { notes } = desk.google;
  const item = notes.threads.find(({ id }) => id === post.thread);
  const own = label(node);
  if (own === 'Edit') return write(desk, own, () => node.click());
  if (own === 'Delete')
    return node.closest('.comment-confirm')
      ? click(node, comments({ $: 'Delete', _0: post }))
      : ui(node);
  if (own === 'Reply') return write(desk, own, () => node.click());
  if (own === 'Resolve' || own === 'Reopen')
    return click(
      node,
      comments({ $: 'Resolve', thread: item.id, isResolved: !item.resolved })
    );
  return ui(node);
}
/** A control of the comment that is being written. */
function onForm(c, desk, node) {
  if (node.localName === 'textarea') {
    if (node.hasAttribute('readonly')) return undefined;
    const next = c.pick(['Thanks!', 'é😀', '  ', 'Why not?', 'x'.repeat(2049)]);
    return node.value === next
      ? undefined
      : write(desk, 'write ' + next.slice(0, 9), () => type(node, next));
  }
  if (node.type === 'submit') return click(node, comments('Post'));
  return write(desk, label(node), () => node.click());
}
function commentDeed(c, desk) {
  const all = desk.controls('comments').filter((own) => !isKept(c, own));
  const form = all.filter(
    (node) =>
      node.closest('form') &&
      (node.type === 'submit' || node.localName === 'textarea')
  );
  const node = c.pick(form.length && c.is(0.6) ? form : all);
  if (!node) return undefined;
  const { notes } = desk.google;
  if (node.closest('form')) return onForm(c, desk, node);
  const article = node.closest('article');
  if (article) {
    const shown = [...document.querySelectorAll('#comments article')];
    const open = notes.threads.filter((t) => !t.resolved);
    const thread = [...open, ...notes.threads.filter((t) => t.resolved)][
      shown.indexOf(article)
    ];
    if (node.matches('.comment-quote'))
      return click(
        node,
        comments({
          $: 'GoTo',
          thread: thread.id,
          staysOpen: window.innerWidth >= 900,
        })
      );
    const posts = [...article.querySelectorAll('.comment-post')];
    const at = posts.indexOf(node.closest('.comment-post'));
    return onPost(desk, node, {
      thread: thread.id,
      reply: at > 0 ? thread.replies[at - 1].id : undefined,
    });
  }
  if (node.matches('.resolved-toggle'))
    return node.getAttribute('aria-expanded') === 'true'
      ? click(node, comments('Release'))
      : ui(node);
  return click(
    node,
    comments(
      { 'Close comments': 'Close', 'Add comment': 'Add', 'Try again': 'Retry' }[
        label(node)
      ]
    )
  );
}

const isSigningIn = (node) => label(node).startsWith('Cancel');
const LINKS = ['one', 'two', 'two?tab=t.1', 'gone', 'one?tab=t.9'];
/** People don't close everything all the time. */
const isKept = (c, node) =>
  /^(Close|Disconnect|Done)/.test(label(node)) && c.is(0.7);
/** Whether something is worth doing that only changes much while a document is open. */
const isWorth = (c, desk) => !!desk.google.file || c.is(0.1);
/** The shortcut for saving. */
const pressSave = () =>
  document.body.dispatchEvent(
    new Event('keydown', {
      bubbles: true,
      cancelable: true,
      key: 's',
      metaKey: true,
      ctrlKey: false,
      shiftKey: false,
      altKey: false,
      repeat: false,
    })
  );
/** What can happen, and how often. */
export const DEEDS = {
  row: [
    8,
    (c, desk) => {
      if (desk.google.file && c.is(0.6)) return undefined;
      const [own, cancel] = desk.controls('row');
      if (!own || (isSigningIn(own) && c.is(0.85))) return undefined;
      if (isSigningIn(own)) return click(own, 'CancelSignIn');
      return cancel && c.is(0.5)
        ? click(cancel, 'CancelSignIn')
        : click(own, desk.google.connected ? 'Settings' : 'Open');
    },
  ],
  settings: [
    12,
    (c, desk) => {
      if (desk.google.action?.kind !== 'settings') return undefined;
      return byLabel(c, desk, 'dialogs', {
        'Open Google Doc': 'Open',
        'New Google Doc': 'New',
        'Recent Google Docs': 'Recent',
        'Reconnect Google': 'Open',
        'Disconnect Google Docs': 'Disconnect',
        Done: { $: 'Dialog', _0: 'Close' },
      });
    },
  ],
  dialog: [
    25,
    (c, desk) => {
      const { action } = desk.google;
      if (!action || action.kind === 'settings') return undefined;
      const all = desk.controls('dialogs');
      const node =
        all.find((own) => own.type === 'submit' && c.is(0.4)) ?? c.pick(all);
      const tell = (what) => ({ $: 'Dialog', _0: what });
      if (!node) return undefined;
      if (node.type === 'radio')
        return {
          name: node.value,
          act: () => node.click(),
          tell: node.checked
            ? undefined
            : tell({ $: 'Choose', _0: node.value }),
        };
      if (node.localName === 'input') {
        const name = c.pick(['New', ' Newer ', '', 'Title of one', 'Ünï😀']);
        // React doesn't hear of a text that was there before.
        if (node.value === name) return undefined;
        return {
          name,
          act: () => type(node, name),
          tell: tell({ $: 'Type', _0: name }),
        };
      }
      return click(node, tell(node.type === 'submit' ? 'Submit' : 'Close'));
    },
  ],
  menu: [
    8,
    (c, desk) =>
      byLabel(c, desk, 'menu', {
        Rename: 'Rename',
        Refresh: 'Refresh',
        Highlight: 'Highlight',
        'Make a local copy': 'Copy',
        Close: 'Close',
        'Google Docs Settings': 'Settings',
        'Reconnect Google': 'Reconnect',
        'Discard edits': 'AskDiscard',
      }),
  ],
  discard: [
    20,
    (c, desk) =>
      byLabel(c, desk, 'discard', {
        'Discard edits': 'Discard',
        Cancel: 'KeepEdits',
      }),
  ],
  actions: [
    8,
    (c, desk) =>
      byLabel(c, desk, 'actions', {
        'Add comment': comments('Add'),
        Comments: comments('Toggle'),
      }),
  ],
  feedback: [
    8,
    (c, desk) =>
      byLabel(c, desk, 'feedback', {
        'Reconnect Google': 'Reconnect',
        'Make a local copy': 'Copy',
        'Discard edits': 'AskDiscard',
        Dismiss: 'Dismiss',
        'Try again': 'Refresh',
      }),
  ],
  tabs: [
    4,
    (c, desk) => {
      const at = c.below(3);
      const node = document.querySelectorAll('#tabs fieldset button')[at];
      return node && desk.controls('tabs').includes(node)
        ? click(node, { $: 'Select', _0: desk.google.file.doc.tabs[at].id })
        : undefined;
    },
  ],
  comments: [90, commentDeed],
  link: [
    20,
    (c, desk) => {
      const say = (act, tellLinks) => ({ name: tellLinks, act, tellLinks });
      const { links } = desk.page;
      if (links.prompt) {
        const all = desk.controls('link');
        const node =
          all.find((own) => own.type === 'submit' && c.is(0.7)) ?? c.pick(all);
        return (
          node &&
          say(() => node.click(), node.type === 'submit' ? 'Agree' : 'Cancel')
        );
      }
      if (desk.front) return undefined;
      if (links.loading)
        return c.is(0.2) ? say(() => links.cancel(), 'Cancel') : undefined;
      return links.error ? say(() => links.dismiss(), 'Dismiss') : undefined;
    },
  ],
  paste: [
    8,
    (c, desk) => {
      // Links are only links in a document on this computer.
      if (
        desk.front ||
        desk.google.file ||
        (desk.page.links.loading && c.is(0.9))
      )
        return undefined;
      const paste = `https://docs.google.com/document/d/${c.pick(LINKS).replace('?', '/edit?')}`;
      return {
        name: paste,
        act: () => desk.page.links.onPasteUrl(paste, () => {}),
        paste,
      };
    },
  ],

  // The editor.

  type: [
    30,
    (c, desk) => {
      const { page, editable, busy } = desk.google;
      if (desk.front || !page || !editable || busy) return undefined;
      // Only a document on this computer opens links, so nobody writes in one of Google's meanwhile.
      if (desk.page.links.loading) return undefined;
      const kinds = c.is(0.9) ? TYPING : undefined;
      const edit = randomEdits(c, schema.nodeFromJSON(page.content), {
        count: 1 + c.below(2),
        kinds,
        odd: 0.01,
      }).toJSON();
      const act = () => {
        desk.google.setError('');
        desk.google.session.edit(edit);
      };
      return { name: 'type', act, edit };
    },
  ],
  select: [
    10,
    (c, desk) => {
      const { page } = desk.google;
      if (!page || desk.front) return undefined;
      const doc = originals.schema.nodeFromJSON(page.content);
      const [from, to] = randomRange(c, doc);
      const own = c.is(0.8)
        ? commentSelection({ doc, selection: { from, to } })
        : undefined;
      if (own && !isWhole(own.quote)) return undefined;
      return {
        name: JSON.stringify(own),
        act: () => desk.google.onCommentSelection(own),
        tell: { $: 'Selected', _0: own },
      };
    },
  ],
  mark: [
    3,
    (c, desk) => {
      const quote = c.pick(desk.google.quotes ?? []);
      return quote && !desk.front
        ? {
            name: quote.id,
            act: () => desk.google.toggleComments(true, quote.id),
            tell: comments({ $: 'Show', _0: quote.id }),
          }
        : undefined;
    },
  ],
  shortcut: [
    3,
    (_c, desk) =>
      desk.google.canComment && !desk.front
        ? { act: () => desk.google.addComment(), tell: comments('Add') }
        : undefined,
  ],
  save: [
    3,
    // It works in front of everything.
    (c, desk) =>
      isWorth(c, desk) ? { act: pressSave, tell: 'Save' } : undefined,
  ],
  leave: [
    1,
    (c, desk) =>
      desk.front || !isWorth(c, desk)
        ? undefined
        : {
            act: () => desk.google.leave(() => desk.note('left')),
            tell: { $: 'Leave', _0: 7 },
          },
  ],

  // The window.

  hide: [
    8,
    (c) => {
      const isVisible = document.hidden;
      if (!isVisible && c.is(0.9)) return undefined;
      return {
        name: String(isVisible),
        act: () => {
          document.hidden = !isVisible;
          document.dispatchEvent(new Event('visibilitychange'));
        },
        tell: { $: 'Visible', _0: isVisible },
      };
    },
  ],
  online: [
    1,
    () => ({
      act: () => window.dispatchEvent(new Event('online')),
      tell: 'Online',
    }),
  ],
  cover: [
    12,
    (c, desk) => {
      const own = document.getElementById('other');
      if (!own && (desk.front || c.is(0.9))) return undefined;
      const act = () => {
        desk.page.isCovered = !own;
        const other =
          own ?? document.body.appendChild(document.createElement('dialog'));
        other.setAttribute('id', 'other');
        if (own) {
          own.close();
          own.remove();
        } else other.showModal();
        desk.shown.draw();
      };
      return {
        name: own ? 'off' : 'on',
        act,
        tell: { $: 'Covered', _0: !own },
      };
    },
  ],

  // Others.

  othersWrite: [
    8,
    (c, desk) => {
      if (!isWorth(c, desk)) return undefined;
      const id = c.is(0.8) ? 'one' : 'two';
      return { name: id, both: ({ drive }) => drive.write(id) };
    },
  ],
  discuss: [
    8,
    (c, desk) => {
      if (!isWorth(c, desk)) return undefined;
      const id = c.is(0.8) ? 'one' : 'two';
      return { name: id, both: ({ drive }) => drive.discuss(id) };
    },
  ],
  access: [
    2,
    (c, desk) => {
      if (!isWorth(c, desk)) return undefined;
      const turned = [
        c.is(0.7) ? 'one' : 'two',
        c.pick([
          'canEdit',
          'canEdit',
          'canCopy',
          'canComment',
          'canRename',
          'hasRevision',
          'hasRevision',
          'tab',
        ]),
      ];
      return {
        name: turned.join(' '),
        both: ({ drive }) => drive.turn(...turned),
      };
    },
  ],
};

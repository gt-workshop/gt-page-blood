// Google, made up: its sign-in, its window with files, Drive and Docs, as far as the editor uses them.
//
// A scene says `google: { files: [file('river', 'Rivers', [line('The river was high.')])] }`. Its `play` gets the same
// Google as `google`, and can change a document the way another person does. In the app the sign-in and the window with
// files are in the browser beside it, so there the scene does what the person does in the browser.
import { SignIn } from './app/sign-in.mjs';
import { START } from './time.mjs';

const MIME = 'application/vnd.google-apps.document';
const MINUTE = 60_000;
const when = (minutes) => new Date(START - minutes * MINUTE).toISOString();

/** A text with a look: run('word', { bold: true }, { comments: ['c1'] }). More is `comments`, `inserted`, `deleted`. */
export const run = (text, style = {}, more = {}) => ({ text, style, ...more });
/** Something in a line that isn't text, in Google's own form: chip('person', { personProperties: { name: 'Ada' } }). */
export const chip = (kind, data = {}, more = {}) => ({
  object: { [kind]: data },
  ...more,
});
/**
 * A paragraph: a text, or a list of texts, runs and chips. `style` is Google's name of it, such as HEADING_2, and
 * `list` is bullets or numbers.
 */
export const line = (content, { style = 'NORMAL_TEXT', list, level } = {}) => ({
  letters: [content].flat().flatMap((part) => {
    const { text, object, ...look } =
      typeof part === 'string' ? { text: part } : part;
    return object
      ? [{ object, look }]
      : Array.from({ length: text.length }, (_, i) => ({
          text: text[i],
          look,
        }));
  }),
  style,
  list,
  level,
});
/** A table of rows of cells. A cell is a text or a list of lines. */
export const grid = (...rows) => ({
  rows: rows.map((cells) =>
    cells.map((cell) => (typeof cell === 'string' ? [line(cell)] : cell))
  ),
});
/** A tab. `more` is what Google keeps beside the text, such as `headers` and `inlineObjects`, or `children`. */
export const tab = (id, title, body, more = {}) => ({
  id,
  title,
  body,
  ...more,
});
/** A thread: comment('c1', 'Ada', 'Is this right?', { quote, replies, resolved, mine }). A reply has the same form. */
export const comment = (id, author, text, more = {}) => ({
  id,
  author,
  text,
  ...more,
});
/**
 * A document of Drive: its tabs, or the lines of its only one. `can` says what the person may not do: `edit`, `copy`,
 * `comment`, `rename`, or `write` in a document that is locked.
 */
export const file = (id, title, content, { comments = [], can = {} } = {}) => ({
  id,
  title,
  tabs: content[0]?.body ? content : [tab('t.1', 'Tab 1', content)],
  comments,
  can: {
    edit: true,
    write: true,
    copy: true,
    comment: true,
    rename: true,
    ...can,
  },
});

const levels = (glyph) => Array.from({ length: 9 }, () => glyph);
const LISTS = {
  bullets: {
    listProperties: { nestingLevels: levels({ glyphSymbol: '●' }) },
  },
  numbers: {
    listProperties: {
      nestingLevels: levels({ glyphType: 'DECIMAL', startNumber: 1 }),
    },
  },
};

/** Numbers every letter of a body as Google does, and calls `see` for each line with its place. */
export function walk(blocks, at, see) {
  blocks.forEach((block, i) => {
    if (block.rows) {
      at++;
      for (const row of block.rows) {
        at++;
        for (const cell of row) at = walk(cell, at + 1, see);
      }
    } else {
      const end = at + block.letters.length + 1;
      see({ blocks, i, line: block, start: at, end });
      at = end;
    }
  });
  return at;
}

/** A body in Google's own form, and where each comment is in it. */
function write(body, tabId) {
  const anchors = {};
  const places = new Map();
  walk(body, 1, ({ line: { letters, style, list, level }, start, end }) => {
    const elements = [];
    let last;
    for (const [i, letter] of [...letters, { text: '\n' }].entries()) {
      const { text, object, look = {} } = letter;
      const at = start + i;
      const { style: textStyle = {}, comments, inserted, deleted } = look;
      for (const id of comments ?? []) {
        const { ranges } = (anchors[`kix.${id}`] ??= {
          anchorId: `kix.${id}`,
          ranges: [],
        });
        if (ranges.at(-1)?.endIndex === at) ranges.at(-1).endIndex++;
        else ranges.push({ startIndex: at, endIndex: at + 1, tabId });
      }
      const suggestions = {
        ...(inserted && { suggestedInsertionIds: [inserted] }),
        ...(deleted && { suggestedDeletionIds: [deleted] }),
      };
      const key = JSON.stringify([textStyle, suggestions]);
      if (text && last?.key === key) {
        last.element.textRun.content += text;
        last.element.endIndex++;
        continue;
      }
      const content = object
        ? Object.fromEntries(
            Object.entries(object).map(([kind, data]) => [
              kind,
              { ...data, textStyle, ...suggestions },
            ])
          )
        : { textRun: { content: text, textStyle, ...suggestions } };
      const element = { startIndex: at, endIndex: at + 1, ...content };
      elements.push(element);
      last = text && { key, element };
    }
    places.set(letters, {
      startIndex: start,
      endIndex: end,
      paragraph: {
        elements,
        paragraphStyle: { namedStyleType: style },
        ...(list && { bullet: { listId: list, nestingLevel: level } }),
      },
    });
  });
  const shape = (blocks) =>
    blocks.map((block) =>
      block.rows
        ? {
            table: {
              rows: block.rows.length,
              columns: block.rows[0].length,
              tableRows: block.rows.map((row) => ({
                tableCells: row.map((cell) => ({
                  content: shape(cell),
                  tableCellStyle: {},
                })),
              })),
            },
          }
        : places.get(block.letters)
    );
  return {
    content: [{ endIndex: 1, sectionBreak: {} }, ...shape(body)],
    anchors,
  };
}

/** Lines in Google's own form, for what stands beside the body: headers, footers and footnotes. */
export const section = (...lines) => ({ content: write(lines).content });

class Refused extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const isInside = (index, { start, end }) => index >= start && index < end;
const everyTab = (tabs) =>
  tabs.flatMap((one) => [one, ...everyTab(one.children ?? [])]);

/** Google's window for signing in, and the one with files. They are scripts of the page, and ask for all they need. */
function scripts(mime) {
  const ask = async (address, questions = {}) =>
    (
      await fetch(
        `${address}?${new URLSearchParams(
          Object.entries(questions).filter(([, value]) => value !== undefined)
        )}`
      )
    ).json();
  const google = (window.google ??= {});
  return {
    signIn() {
      google.accounts = {
        oauth2: {
          initTokenClient: ({ callback, error_callback, ...options }) => ({
            async requestAccessToken() {
              const isClicked = navigator.userActivation.isActive;
              const answer = await ask(
                'https://accounts.google.com/o/oauth2/v2/auth',
                options
              );
              if (!isClicked) error_callback({ type: 'popup_failed_to_open' });
              else if (answer.type) error_callback(answer);
              else callback(answer);
            },
          }),
          hasGrantedAllScopes: (answer, scope) =>
            answer.scope.split(' ').includes(scope),
          revoke: (token, done) =>
            ask('https://oauth2.googleapis.com/revoke', { token }).then(done),
        },
      };
    },
    files() {
      class View {
        setMimeTypes(type) {
          this.type = type;
          return this;
        }
        setFileIds(only) {
          this.only = only;
          return this;
        }
      }
      class Builder {
        options = {};
        addView(view) {
          Object.assign(this.options, view);
          return this;
        }
        setAppId(app) {
          this.options.app = app;
          return this;
        }
        setDeveloperKey(key) {
          this.options.key = key;
          return this;
        }
        setOAuthToken(token) {
          this.options.token = token;
          return this;
        }
        setCallback(callback) {
          this.callback = callback;
          return this;
        }
        build() {
          const { options, callback } = this;
          const box = document.createElement('div');
          box.role = 'dialog';
          box.ariaLabel = 'Google Drive';
          box.style.cssText =
            'position:fixed;z-index:9999;top:120px;left:10%;width:360px;padding:20px;background:#fff;color:#000;border:2px solid #000';
          const add = (name, answer) => {
            const button = document.createElement('button');
            button.textContent = name;
            button.style.cssText = 'display:block;margin:8px;color:#000';
            button.onclick = () => callback(answer);
            box.append(button);
          };
          return {
            async setVisible() {
              document.body.append(box);
              const files = await ask(
                'https://content.googleapis.com/picker',
                options
              );
              for (const { id, name, type = mime } of files)
                add(name, {
                  action: 'picked',
                  docs: [{ id, mimeType: type }],
                });
              add('Cancel', { action: 'cancel' });
              callback({ action: 'loaded' });
            },
            dispose: () => box.remove(),
          };
        }
      }
      window.gapi = { load: (_, { callback }) => setTimeout(callback, 10) };
      google.picker = {
        Action: { PICKED: 'picked', CANCEL: 'cancel', ERROR: 'error' },
        DocsView: View,
        PickerBuilder: Builder,
      };
    },
  };
}
const script = (name) => ({
  type: 'text/javascript',
  text: `(${scripts})(${JSON.stringify(MIME)}).${name}();`,
});

/** The address of the editor with a document, or with one of its tabs. */
export const link = (id, tabId) =>
  `/https://docs.google.com/document/d/${id}/edit${tabId ? `?tab=${tabId}` : ''}`;
/** Signs in because a link needs it. The app asks for that in the person's browser. */
export async function connect({ click, google, host, wait }, options) {
  await click('button', 'Connect Google Docs', { in: ['dialog'], ...options });
  if (!host) return;
  await google.allow();
  await wait(1000);
}

/** Pastes the address of a document into the first of `few()`, because the app has no address of its own. */
async function pasteLink({ clickText, paste }, address) {
  await clickText('Dear Ada,');
  await paste(address.slice(1));
}
/** Opens a document in the app by its link, and signs in for it. */
export async function openInApp(person, id) {
  await pasteLink(person, link(id));
  await connect(person);
}

/** A scene that begins with the address of a document, and with its link in a native window. */
export const byLink = (scene) => ({
  ...scene,
  native: {
    ...scene.native,
    address: undefined,
    async play(person) {
      await pasteLink(person, scene.address);
      await (scene.play ?? (({ capture }) => capture()))(person);
    },
  },
});

/** Makes scenes that begin with the first of some documents open: `scene(name, play, { files, … })`. */
export const begin =
  (usual, stored) =>
  (name, play, { files = usual, ...more } = {}) =>
    byLink({
      name,
      stored,
      google: { files },
      address: link(files[0].id),
      async play(person) {
        await connect(person);
        await play(person);
      },
      ...more,
    });

/** Where Google is, for scenes in which a part of it answers something else or nothing. */
export const AT = {
  signIn: 'https://accounts.google.com/gsi/client',
  consent: 'https://accounts.google.com/o/oauth2/*',
  /** Only the app asks here itself. */
  token: 'https://oauth2.googleapis.com/token',
  revoke: 'https://oauth2.googleapis.com/revoke*',
  picker: 'https://apis.google.com/js/api.js',
  files: 'https://content.googleapis.com/picker*',
  docs: 'https://docs.googleapis.com/*',
  drive: 'https://www.googleapis.com/*',
};
/** An answer with data, and one that says no. */
export const json = (value) => ({
  type: 'application/json',
  text: JSON.stringify(value),
});
export const refusal = (status, message = '') => ({
  status,
  ...json({ error: { code: status, message } }),
});

/**
 * The editor's own settings for Google, which a build gets from its environment. The original that runs for
 * comparisons was built without any, so they are added on the way. If the new version keeps them somewhere else, this
 * is the place to say where.
 */
export function configure(text) {
  const settings =
    'VITE_GOOGLE_CLIENT_ID:`test-client`,VITE_GOOGLE_API_KEY:`test-key`,VITE_GOOGLE_APP_ID:`1234`,';
  const configured = text.replaceAll(/(?<={)(?=BASE_URL:`)/g, () => settings);
  return configured === text ? undefined : configured;
}
/**
 * Takes the names that Google knows a version by out of its scripts, for a scene in which Google doesn't know it. The app
 * has one of its own. Only the original on the web was built without any.
 */
export function unset(text) {
  const changed = text.replaceAll(/(["'`])test-(?:client|app)[\w.]*\1/g, '``');
  return changed === text ? undefined : changed;
}

/** What the person gives the editor when they sign in. */
export const SESSION = {
  access_token: 'test-token',
  token_type: 'Bearer',
  expires_in: 3600,
  scope: 'https://www.googleapis.com/auth/drive.file',
};

export class Google extends SignIn {
  constructor({ files = [], others = [] }) {
    super();
    /** The files that the person may give to the editor. Those that aren't documents are `others`. */
    this.files = structuredClone(files).map((one) => ({
      version: 1,
      changes: [],
      ...one,
    }));
    this.others = others;
    this.sites = {
      [AT.signIn]: script('signIn'),
      [AT.picker]: script('files'),
      [AT.consent]: json(SESSION),
      [AT.token]: ({ body }) =>
        this.isSame(new URLSearchParams(body)) ? json(SESSION) : refusal(400),
      [AT.revoke]: json({ successful: true }),
      [AT.files]: ({ url }) =>
        json(
          [
            ...this.files.map(({ id, title }) => ({ id, name: title })),
            ...this.others,
          ].filter(({ id }) => {
            const only = url.searchParams.get('only');
            return !only || only === id;
          })
        ),
      [AT.docs]: (request) => this.#answer(request),
      [AT.drive]: (request) => this.#answer(request),
    };
  }

  #answer(request) {
    try {
      if (request.headers.authorization !== 'Bearer test-token')
        throw new Refused(
          401,
          'Request had invalid authentication credentials.'
        );
      const { host, pathname, searchParams } = request.url;
      const body = request.body ? JSON.parse(request.body) : undefined;
      const [, , , id, kind, thread, replies, reply] =
        host === 'docs.googleapis.com' ? [] : pathname.split('/').slice(1);
      if (host === 'docs.googleapis.com') {
        const [name, action] = (pathname.split('/')[3] ?? '').split(':');
        if (!name) return json({ documentId: this.#create(body.title) });
        if (action) return json(this.#save(this.#file(name), body));
        return json(this.#read(this.#file(name), searchParams));
      }
      if (!id) return json(this.#recent(searchParams));
      const found = this.#file(id);
      if (!kind)
        return json(
          request.method === 'PATCH'
            ? this.#rename(found, body.name)
            : this.#describe(found)
        );
      if (!thread)
        return json(
          request.method === 'POST'
            ? this.#note(this.#comment(found, body))
            : { comments: found.comments.map((one) => this.#note(one)) }
        );
      return json(
        this.#discuss(found, request.method, { thread, replies, reply, body })
      );
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      return refusal(error.status, error.message);
    }
  }

  #file(id) {
    const found = this.files.find((one) => one.id === id);
    if (!found) throw new Refused(404, 'Requested entity was not found.');
    return found;
  }

  #create(title) {
    const id = `created-${this.files.length + 1}`;
    this.files.unshift({
      version: 1,
      changes: [],
      ...structuredClone(file(id, title, [line('')])),
    });
    return id;
  }

  #rename(found, title) {
    if (!found.can.rename) throw new Refused(403, 'No permission.');
    found.title = title;
    found.version++;
    return { id: found.id };
  }

  #describe({ version, can, trashed = false }) {
    return {
      mimeType: MIME,
      trashed,
      version: String(version),
      capabilities: {
        canEdit: can.edit,
        canModifyContent: can.edit && can.write,
        canCopy: can.copy,
        canDownload: can.copy,
        canComment: can.comment,
        canRename: can.rename,
      },
    };
  }

  #recent(asked) {
    // Google gives its lists in parts.
    const from = Number(asked.get('pageToken') ?? 0);
    const size = Number(asked.get('pageSize'));
    return {
      files: this.files.slice(from, from + size).map(({ id, title }, i) => ({
        id,
        name: title,
        modifiedTime: when((from + i) * 60),
      })),
      ...(this.files.length > from + size && {
        nextPageToken: String(from + size),
      }),
    };
  }

  #read(found, asked) {
    const revisionId = `r${found.changes.length + 1}`;
    if (asked.get('fields') === 'revisionId')
      return found.can.edit ? { revisionId } : {};
    // Who may only read gets a view without suggestions, and no revision.
    if (asked.has('suggestionsViewMode') && !found.can.edit)
      throw new Refused(403, 'The caller does not have permission');
    const shape = ({ id, title, body, children = [], ...more }) => {
      const { content, anchors } = write(body, id);
      return {
        tabProperties: { tabId: id, title },
        documentTab: {
          body: { content },
          lists: LISTS,
          ...more,
          commentAnchors: anchors,
        },
        childTabs: children.map(shape),
      };
    };
    return {
      documentId: found.id,
      title: found.title,
      ...(found.can.edit && {
        revisionId,
        suggestionsViewMode: 'SUGGESTIONS_INLINE',
        commentsViewMode: 'COMMENTS_VIEW_MODE_INCLUDED',
      }),
      comments: found.comments.map(({ id, resolved }) => ({
        commentId: id,
        anchorId: `kix.${id}`,
        status: resolved ? 'RESOLVED' : 'OPEN',
      })),
      tabs: found.tabs.map(shape),
    };
  }

  #save(found, { requests, writeControl = {} }) {
    if (!found.can.edit || !found.can.write)
      throw new Refused(403, 'The caller does not have permission');
    const now = found.changes.length + 1;
    const { requiredRevisionId, targetRevisionId } = writeControl;
    const from = Number((requiredRevisionId ?? targetRevisionId).slice(1));
    if (requiredRevisionId && from !== now)
      throw new Refused(
        400,
        'The required revision ID does not match the latest revision.'
      );
    // What others wrote since then moves the places that are meant.
    const later = found.changes.slice(from - 1).flat();
    const replies = this.change(found.id, requests, (index) =>
      later.reduce(
        (at, { index: where, removed, added }) =>
          at <= where ? at : Math.max(where, at - removed) + added,
        index
      )
    );
    return {
      documentId: found.id,
      replies,
      commentUpdateState: 'ALL_SAVED',
      writeControl: requiredRevisionId
        ? { requiredRevisionId: `r${now + 1}` }
        : { targetRevisionId },
    };
  }

  /** Another person writes something before a text that is there, or takes it away. */
  insert(id, text, before) {
    const location = this.#place(id, before);
    this.change(id, [{ insertText: { location, text } }]);
  }

  remove(id, text) {
    const { index, tabId } = this.#place(id, text);
    const range = { tabId, startIndex: index, endIndex: index + text.length };
    this.change(id, [{ deleteContentRange: { range } }]);
  }

  #place(id, text) {
    for (const { id: tabId, body } of everyTab(this.#file(id).tabs)) {
      let index;
      walk(body, 1, ({ line: { letters }, start }) => {
        const at = letters.map((letter) => letter.text ?? '\0').join('');
        if (at.includes(text)) index ??= start + at.indexOf(text);
      });
      if (index !== undefined) return { tabId, index };
    }
    throw new Error(`There is no “${text}” in the Google document`);
  }

  /** Changes a document with Google's own requests: change('river', [{ insertText: { location: { index: 1 }, text } }]). */
  change(id, requests, moved = (index) => index) {
    const found = this.#file(id);
    const moves = [];
    const replies = requests.map((request) => {
      const [[kind, data]] = Object.entries(request);
      const { tabId, index, startIndex, endIndex } =
        data.location ?? data.range ?? {};
      const { body } = everyTab(found.tabs).find(
        (one) => !tabId || one.id === tabId
      );
      const from = moved(index ?? startIndex);
      const to = endIndex === undefined ? from : moved(endIndex);
      return this.#edit(found, body, kind, { ...data, from, to, moves }) ?? {};
    });
    found.changes.push(moves);
    found.version++;
    return replies;
  }

  #edit(found, body, kind, { from, to, moves, ...data }) {
    const lines = [];
    walk(body, 1, (one) => lines.push(one));
    const touched = lines.filter(({ start, end }) => start < to && end > from);
    const names = data.fields?.split(',') ?? [];
    switch (kind) {
      case 'insertText': {
        const at = lines.find((one) => isInside(from, one));
        if (!at) throw new Refused(400, `There is no text at ${from}.`);
        const { letters } = at.line;
        const offset = from - at.start;
        const { look = {} } = letters[offset - 1] ?? letters[offset] ?? {};
        const { style } = look;
        const parts = data.text.split('\n').map((part) =>
          Array.from({ length: part.length }, (_, i) => ({
            text: part[i],
            look: { style },
          }))
        );
        parts[0].unshift(...letters.slice(0, offset));
        parts.at(-1).push(...letters.slice(offset));
        at.blocks.splice(
          at.i,
          1,
          ...parts.map((part) => ({ ...at.line, letters: part }))
        );
        moves.push({ index: from, removed: 0, added: data.text.length });
        return undefined;
      }
      case 'deleteContentRange': {
        const [first, last] = [touched[0], touched.at(-1)];
        if (!first || first.blocks !== last.blocks)
          throw new Refused(400, `The range ${from}–${to} is not valid.`);
        // A line ends with a sign of its own. Without it the next line goes on.
        const next = to === last.end ? last.blocks[last.i + 1] : undefined;
        if (to === last.end && !next?.letters)
          throw new Refused(400, 'The last line of a text has to stay.');
        const rest = next
          ? next.letters
          : last.line.letters.slice(to - last.start);
        first.blocks.splice(first.i, last.i - first.i + (next ? 2 : 1), {
          ...first.line,
          letters: [
            ...first.line.letters.slice(0, from - first.start),
            ...rest,
          ],
        });
        moves.push({ index: from, removed: to - from, added: 0 });
        return undefined;
      }
      case 'updateTextStyle':
        for (const { line: one, start } of touched)
          one.letters.forEach((letter, i) => {
            if (start + i < from || start + i >= to) return;
            const style = { ...letter.look.style };
            for (const name of names) {
              delete style[name];
              if (name in data.textStyle) style[name] = data.textStyle[name];
            }
            letter.look = { ...letter.look, style };
          });
        return undefined;
      case 'updateParagraphStyle':
        for (const { line: one } of touched)
          if (names.includes('namedStyleType'))
            one.style = data.paragraphStyle.namedStyleType;
        return undefined;
      case 'createParagraphBullets':
        for (const { line: one } of touched) {
          one.list = data.bulletPreset.startsWith('NUMBERED')
            ? 'numbers'
            : 'bullets';
          one.level = 0;
        }
        return undefined;
      case 'deleteParagraphBullets':
        for (const { line: one } of touched) one.list = one.level = undefined;
        return undefined;
      case 'insertComment': {
        const { id } = this.#comment(found, {
          content: data.content,
          quotedFileContent: {
            value: touched
              .map(({ line: one, start }) =>
                one.letters
                  .filter((_, i) => start + i >= from && start + i < to)
                  .map(({ text }) => text)
                  .join('')
              )
              .join('\n'),
          },
        });
        for (const { line: one, start } of touched)
          one.letters.forEach((letter, i) => {
            if (start + i >= from && start + i < to)
              letter.look = {
                ...letter.look,
                comments: [...(letter.look.comments ?? []), id],
              };
          });
        return { insertComment: { commentThread: { commentId: id } } };
      }
      default:
        throw new Error(`The made-up Google doesn’t know ${kind} yet`);
    }
  }

  /** What another person writes beside a document: comment('river', comment('c2', 'Ada', 'Yes.')). */
  comment(id, one) {
    const found = this.#file(id);
    found.comments = [
      ...found.comments.filter((old) => old.id !== one.id),
      one,
    ];
  }

  #comment(found, { content, quotedFileContent }) {
    if (!found.can.comment) throw new Refused(403, 'No permission.');
    const one = {
      id: `new-${found.comments.length + 1}`,
      author: 'Me',
      mine: true,
      text: content,
      quote: quotedFileContent?.value,
      minutes: 0,
    };
    found.comments.unshift(one);
    return one;
  }

  #note({ id, author, text, mine = false, minutes = 90, ...one }) {
    return {
      id,
      author: { displayName: author, me: mine },
      content: text,
      createdTime: when(minutes),
      ...(one.quote && { quotedFileContent: { value: one.quote } }),
      resolved: one.resolved ?? false,
      replies: (one.replies ?? []).map((reply) => this.#note(reply)),
    };
  }

  #discuss(found, method, { thread, replies, reply, body }) {
    const one = found.comments.find(({ id }) => id === thread);
    if (!one) throw new Refused(404, 'Comment not found');
    one.replies ??= [];
    const post =
      replies && reply ? one.replies.find(({ id }) => id === reply) : one;
    if (!post) throw new Refused(404, 'Reply not found');
    if (method === 'DELETE') {
      if (post === one)
        found.comments = found.comments.filter((other) => other !== one);
      else one.replies = one.replies.filter((other) => other !== post);
      return {};
    }
    if (method === 'PATCH') {
      post.text = body.content;
      return { id: post.id };
    }
    if (body.action) one.resolved = body.action === 'resolve';
    const answer = {
      id: `${thread}-${one.replies.length + 1}`,
      author: 'Me',
      mine: true,
      text: body.content ?? '',
      minutes: 0,
    };
    one.replies.push(answer);
    return { id: answer.id };
  }
}

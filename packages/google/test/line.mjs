// The line between our code and a client with the interface of the original's: every request that ours makes becomes a call
// of that client, and its answer comes back as Google would write it.
import { googleErrors } from '../../../apps/page/src/library/errors.ts';
import { GoogleError } from '../../../apps/page/src/library/googleClient.ts';

/** `host.Net` for a program that runs in a test. */
export const LINE = String.raw`
/// What the test server answers: the status and the body of it. Nothing at all is a server that can't be reached.
priv fn reply(asked: str) -> str needs { std.tasks.Tasks } { js.expr("globalThis.googleReply(#0)", wait: true) }
priv layer Line: host.Net needs { std.tasks.Tasks } {
    fn send(move r: host.Request) -> host.Response fails { host.NoAnswer } {
        let o = json.object()
        let method = r.method
        o.put("method", json.text("$method".replace("Method.", "").upper()))
        o.put("url", json.text(r.url))
        for (name, value) in r.headers { if name == "Authorization" { o.put("token", json.text(value)) } }
        o.put("body", json.text(r.body))
        let answer = reply(o.done().write())
        if answer.is_empty() { fail .Unreachable { detail: "" } }
        host.Response { status: (std.num.parse_u64(answer[0..3]) ?? 0).to_u32(), body: answer[3..].clone() }
    }
}`;

const MIME = 'application/vnd.google-apps.document';
const STATUS = {
  expired: 401,
  limit: 429,
  denied: 403,
  missing: 404,
  conflict: 409,
  invalid: 400,
};
const lines = new Map();
/** Gives a request to the client that the session with this token has, as Google would answer it. */
globalThis.googleReply = async (asked) => {
  const { token, ...request } = JSON.parse(asked);
  // A test can have several tokens for the same client, such as `s1.2`.
  return lines.get(token.replace(/^Bearer /, '').split('.')[0])(request);
};

/** Google's form of a comment that a client answers with. */
const posted = ({ id, text, author, createdTime, mine }) => ({
  id,
  content: text,
  createdTime,
  author: { displayName: author, me: mine },
});
const commented = (thread) => ({
  ...posted(thread),
  quotedFileContent: { value: thread.quote },
  resolved: thread.resolved,
  replies: thread.replies.map(posted),
});

/** Calls the functions of an original client for the requests that ours makes. */
function serve(client) {
  let refused;
  const files = {
    GET: async ({ searchParams }, [id]) => {
      if (searchParams.has('commentsViewMode'))
        return await client.get(id).catch((error) => {
          refused = error;
          throw error;
        });
      // Ours asks for less when Google refuses. The original does that in its client.
      if (!searchParams.has('fields')) throw refused;
      return { revisionId: await client.revision(id) };
    },
    POST: async (
      _url,
      [id],
      { requests, writeControl: { targetRevisionId, requiredRevisionId } }
    ) => {
      const { insertComment } = requests[0];
      if (insertComment) {
        const commentId = await client.insertComment(
          id,
          requiredRevisionId,
          insertComment.range,
          insertComment.content
        );
        return {
          commentUpdateState: 'ALL_SAVED',
          replies: [{ insertComment: { commentThread: { commentId } } }],
        };
      }
      const revision = await client.save(
        id,
        targetRevisionId ?? requiredRevisionId,
        requests,
        !!targetRevisionId
      );
      return { documentId: id, writeControl: { requiredRevisionId: revision } };
    },
  };
  const drive = {
    GET: async (_url, [id]) => {
      const { version, canEdit, canCopy, canComment, canRename } =
        await client.metadata(id);
      const capabilities = {
        canEdit,
        canModifyContent: canEdit,
        canCopy,
        canDownload: canCopy,
        canComment,
        canRename,
      };
      return { mimeType: MIME, version, capabilities };
    },
    PATCH: async (_url, [id], { name }) => {
      await client.rename(id, name);
      return { id };
    },
  };
  // The list of all files has no file in its address, and neither has the one that a new document comes from.
  const lists = {
    GET: async () => ({
      files: (await client.recent()).map(({ id, title, modified }) => ({
        id,
        name: title,
        modifiedTime: modified,
      })),
    }),
    POST: async (_url, _ids, { title }) => ({
      documentId: await client.create(title),
    }),
  };
  const comments = {
    GET: async (_url, [id]) => ({
      comments: (await client.comments(id)).map(commented),
    }),
    POST: async (
      _url,
      [id, , thread],
      { content, quotedFileContent, action }
    ) => {
      if (!thread)
        return commented(
          await client.createComment(id, content, quotedFileContent?.value)
        );
      await (action
        ? client.setResolved(id, thread, action === 'resolve')
        : client.reply(id, thread, content));
      return {};
    },
    PATCH: async (_url, [id, , thread, , reply], { content }) =>
      void (await client.editComment(id, thread, content, reply)),
    DELETE: async (_url, [id, , thread, , reply]) =>
      void (await client.deleteComment(id, thread, reply)),
  };
  return async ({ method, url, body }) => {
    const address = new URL(url);
    const [, kind, path] = address.pathname.match(
      /^\/(drive|v1)\/(?:v3\/files|documents)(?:\/(.*?))?(?::batchUpdate)?$/
    );
    const ids = path?.split('/').map(decodeURIComponent);
    const call = !ids
      ? lists
      : kind === 'v1'
        ? files
        : ids.length > 1
          ? comments
          : drive;
    try {
      return (
        '200' +
        JSON.stringify(
          (await call[method](address, ids, body && JSON.parse(body))) ?? {}
        )
      );
    } catch (error) {
      // What isn't an error of Google's is a connection that broke.
      return error instanceof GoogleError
        ? `${STATUS[error.code] ?? 500}{}`
        : '';
    }
  };
}

let count = 0;
/** The token for requests that go to this client. */
export function connect(client) {
  const token = 's' + count++;
  lines.set(token, serve(client));
  return token;
}
/** The name that the original has for a trouble. It has one for both ways in which an access can end. */
export const code = (name) =>
  name
    .replace(/^(Trouble|Refusal)\./, '')
    .replace('Refused', 'Expired')
    .replace(/^./, (c) => c.toLowerCase());
export const message = (name) => googleErrors[code(name)];

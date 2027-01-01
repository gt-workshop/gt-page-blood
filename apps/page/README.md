# GT Page editor

> **This is the original version of the editor, in TypeScript.** It stays as the reference for [the product, which is written in Blood](../../README.md), and doesn't change any more. Put `original:` before the commands on this page that run in the workspace root: `pnpm original:dev`.

GT Page is a local Electron word processor with a [web app](https://gt.page/). Both run the same editor and [gt-grader](../../npm/grader) on your device. You can write, review suggestions and save drafts offline in the desktop app without an account.

Both versions can open public Markdown from GitHub and other websites without signing in. [Google Docs](GOOGLE.md) is the only account connection on the web. The desktop app also lets you [check with Pangram](#check-with-pangram) and [review fixes with ChatGPT](#suggested-fixes-with-chatgpt).

## Run it

Use Node 26.15.1 and pnpm 12.29.0. Run these commands from the [workspace root](../..).

```sh
pnpm install --frozen-lockfile
pnpm dev
```

`pnpm dev` builds the grader and desktop app, then opens GT Page. Run it again after changing the source. Use these commands from the workspace root for subsequent launches and other builds.

| Command                | What it does                                                                                                       |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `pnpm start`           | Opens the last desktop build.                                                                                      |
| `pnpm build:desktop`   | Builds the desktop app without opening it.                                                                         |
| `pnpm package:desktop` | Builds a standalone app for this computer’s platform.                                                              |
| `pnpm dev:web`         | Starts the [web editor](http://localhost:9463/). Restart after changing grader sources.                            |
| `pnpm build:web`       | Builds the production web app.                                                                                     |
| `pnpm preview`         | Serves the last web build at [localhost:9464](http://localhost:9464/).                                             |
| `pnpm bench:app`       | Measures desktop startup, typing, grading and reopening a saved draft. Add `--target both` to include the web app. |

See the [desktop setup and architecture](../desktop/README.md) and [benchmark guide](../desktop/bench/README.md). Paths below are relative to `apps/page`.

The desktop app has its own Library. On the web, the Library depends on the site origin and browser profile. To move a draft, click the document name, choose **Download Markdown** or **Download MDX**, then choose **Import document** in the other Library. Version history stays with the original draft.

## Deploy on Vercel

Import this repository with `apps/page` as the root directory and the TanStack Start preset. Include files outside the root directory so the build can use the workspace grader. Use Node.js 26.x and leave the output directory at its default. [vercel.json](vercel.json) installs the pinned workspace dependencies and runs the web build. On Vercel, the [Nitro plugin](https://vercel.com/docs/frameworks/full-stack/tanstack-start) packages the server routes and static files.

Use [the Google setup guide](GOOGLE.md) for Google Docs and [the desktop release guide](../desktop/README.md) for installer URLs. The editor works without either integration.

## Try it

- Paste a public HTTPS URL on its own in a local draft. GT Page opens the site’s Markdown in a separate draft. Direct links to `.md`, `.mdx` and `.markdown` files also work. In a browser, you can also put `gt.page/` before the address. Try the [General Translation quickstart](https://gt.page/https://generaltranslation.com/en-US/docs/platform/core/v12/quickstart). See [Open Markdown from a website](../docs/content/page/documents.md#open-markdown-from-a-website).
- Paste a public GitHub Markdown file URL such as `https://github.com/facebook/react/blob/main/README.md` or [open it in the web editor](https://gt.page/https://github.com/facebook/react/blob/main/README.md). Reopening the link in the same Library resumes your local draft. Public links work without an account.
- On desktop, [connect GitHub](GITHUB.md) in the Library and choose **Import repository**. If you’re already connected, choose **GitHub Settings → Import repository**. Browse folders or search by path, edit several pages locally, then choose **Create pull request** to review and send your changes together.
- For scheduled saves, open **GitHub Settings → Repository settings** and select **New writing branch**. It defaults to a push every five minutes. You can also choose an existing branch, adjust the schedule or edit an open pull request. Pull requests always use manual pushes.
- Paste raw Markdown into a local draft or choose **Import document** from the document menu to open a `.md`, `.markdown` or `.mdx` file. The file type appears beside the document name. Edit the text, then choose **Copy as MDX**, **Download MDX** or **Download Markdown** from the same menu. See [Edit Markdown from GitHub](../docs/content/page/documents.md#edit-markdown-from-github).
- Choose **MDX** in the toolbar to insert JSX or edit the document source. In the quickstart, switch between package managers, edit an install command, then choose **⋯ → Edit JSX source** to see the change. See [Edit JSX in MDX](../docs/content/page/documents.md#edit-jsx-in-mdx).
- Choose **Connect Google Docs** in the Library. On desktop, keep GT Page open and sign in through your default browser. On the web, sign in from the editor. Open **Google Docs Settings** in the Library and choose **New Google Doc**, **Open Google Doc** or **Recent Google Docs** to work directly in Drive. You can also paste a Google Docs URL on its own in a local draft or put `gt.page/` before the URL in a browser. If asked, select the linked file in Drive. Links with `?tab=t.1` open that tab. Supported edits save automatically to the original. Wait for **Saved to Google** before closing GT Page. The app owner [configures Google access once](GOOGLE.md).
- Choose **New folder** beside **Documents** to organize local drafts. Drag a file onto a folder or between files in another folder. On touchscreens, drag the file icon. Drop on **Documents** or just below the last row to return to the top level. You can also choose **Move** from the file’s menu.
- Use the arrow keys to navigate files and expand or collapse folders. Press Alt (Option on Mac) and ↑ or ↓ to reorder a file within its folder. Each Library remembers its folders and file order.
- Start typing on the blank page or click **New document**. To make a title, select text in a paragraph or place the caret on an empty line, then choose **Normal text → Title**. Press Enter at the end of a title to continue in normal text.
- Select text or place the caret where you want to type. Click **Font size** beside the text style to choose a preset or type a point size and press Enter. Use **−** or **+** to change each size by one point. For the keyboard shortcuts, hold ⌘ + Shift (Ctrl + Shift on Windows and Linux) and press comma to shrink or period to enlarge.
- A local file takes its name from a Title block or the opening words as you type. To set a fixed name, click the file name and choose **Rename**. Clear the name to resume automatic naming.
- Drag the inside edge of **Library** to resize it. GT Page remembers the width. Double-click the edge to restore its automatic width. With the divider focused, use the arrow keys to resize or Enter to reset.
- Open **The shape of language**. Click a highlight to see its writing suggestion beside the text. Nearby suggestions stack in document order. On small screens the cards appear below the document. Choose the readability indicator at the top right, then **Manage rules** to set the starting grades for **Hard to read** and **Very hard to read** or toggle checks.
- Right-click a word, selection, link, image or writing highlight for editing actions. Press Shift+F10 to open the menu from the keyboard. On the web, hold Shift while right-clicking for the browser’s own menu, including spelling suggestions.
- Choose **Dismiss comment** (×) to hide one writing suggestion and its highlight. Dismissal follows the passage through edits elsewhere until you change the flagged text or reopen the document. It leaves the document and reading grade unchanged.
- Use the arrow keys to move through menus and saved versions. In a dialog, Enter normally runs the primary action. Destructive actions such as **Delete** start with **Cancel** focused. Tab to choose a different action or press Escape to cancel.
- Use **Version history** to save up to 25 manual snapshots per document. A draft that matches the latest snapshot isn’t saved again. Restoring a snapshot first saves your current draft.

## Check with Pangram

Choose **Connect Pangram** in the desktop Library and approve access in your browser. While you wait, you can keep writing or cancel sign-in with the × beside **Finish in browser**.

Once Pangram confirms access, GT Page opens a setup window with **Check documents automatically** on. Checks start when you close the window. To connect without automatic checks, turn the switch off first.

GT Page uses [Pangram’s OAuth service](https://www.pangram.com/solutions/mcp) and the account you select there. No API key or developer setup is required in GT Page. A check uses developer API credits, separate from dashboard scans.

Open **Pangram Settings** in the Library. Select **Check documents automatically** and choose **Save changes**. Enabling this setting checks the current document immediately. GT Page then checks each document you open. After two seconds without edits, it rechecks the changed paragraphs with about 500 words of context, or the whole document if it’s under 600 words or the edits span most of it. Unopened documents are never sent. GT Page starts up to 24 new scans per rolling minute. When the limit is reached, the current check waits for capacity.

Only check text you have permission to share. The built-in editor sends the text it grades, including prose in structured data. Empty drafts and documents with more than 200,000 characters of projected text are skipped. It masks inline code and MDX expressions. For a Google Doc, the check covers the open tab and requires permission to copy. Checks are unavailable in a saved custom editor or in Safe Mode.

The async `pangram.likelyAI` plugin marks passages classified as AI-generated. Select the **Likely AI-generated** note with the orange fox to find a passage. Each note shows the passage’s calibrated confidence when available, or the confidence level Pangram supplies. Treat each result as a prompt for review. AI-assisted and human-written passages get no Pangram note. The findings leave the grade and document unchanged and never post comments to Google or GitHub.

Editing or switching documents cancels the check on the previous text. **Pangram Settings → Cancel check** stops the current scan. Pangram may already have charged for submitted text. Automatic checks reuse recent results for unchanged prose across document switches and page refreshes while GT Page stays open. To pause checks, clear **Check documents automatically** and save. Choose **Pangram Settings → Disconnect** to remove the saved connection.

## Suggested fixes with ChatGPT

Choose **Connect ChatGPT** in the desktop Library and approve access in your browser. While you wait, you can keep writing or cancel sign-in with the × beside **Finish in browser**.

Once ChatGPT confirms access, GT Page opens a setup window with **Suggest fixes automatically** on. Suggestions start when you close the window. To connect without sharing text, turn the switch off first.

GT Page uses the [open-source sign-in flow](https://developers.openai.com/siwc/token-sharing-open-source). The desktop main process stores credentials locally with Electron’s safe storage and sends requests directly to OpenAI. No API key is required.

With automatic fixes enabled, GT Page checks for saved results when you open or edit a document in the built-in editor. For new issues, it sends flagged prose, the built-in check’s advice and up to 160 characters on either side to OpenAI. This includes editable GitHub and Google documents and works even when the suggestion panel is hidden. Safe mode, custom editor frames, custom checks, read-only documents, copy-restricted documents and code are excluded. Local grading continues when offline or disconnected.

At 40 eligible comments or about 40,000 characters, GT Page requires a separate **Suggest fix** click for each new fix. This applies to pasted text, imports and existing drafts. The size check uses the editor’s document size, including block boundaries, so it works before the full list of comments arrives. Saved fixes still appear after a local check. Dismissing comments below the threshold leaves the remaining passages manual.

After an edit, GT Page waits for two seconds of quiet before requesting automatic fixes. Repeated edits after a request increase the minimum interval to 5, 10 and then 15 seconds. The interval resets after 30 seconds without a request. Explicit requests skip the typing delay. Dismissing the last occurrence of a queued issue cancels its request.

The desktop app starts at most 24 model requests in any 60 seconds across all documents. Drafts, reviews, revisions and retries share this limit. Further requests wait for a slot. Cache lookups and local grading continue immediately. Adjust the thresholds and rate in [src/editor/fixLimits.ts](src/editor/fixLimits.ts).

GT Page tries each draft on a local copy of the affected paragraph with your enabled built-in checks and difficulty thresholds. ChatGPT reviews the exact edited excerpt and any new or unresolved check types. If the edit copies a phrase from outside the quoted span, GT Page asks for a revision. A rewrite appears only if the original finding is gone, the edit introduces no new findings and ChatGPT approves that exact wording. Each revision goes through both checks again. There is no revision limit. A decline or a repeated draft ends that attempt without showing a fix. Each request counts toward your ChatGPT plan.

Click a highlight to review the **Suggested fix** beneath the comment. When a fix needs surrounding words, the card quotes the exact phrase it will replace. Click anywhere in the **Suggested fix** section below the divider to apply the edit in one undoable step. GT Page then checks the edited sentence again and refreshes suggestions for any remaining issues.

Choose **ChatGPT Settings** in the Library to enable or pause suggestions, choose a model, manage usage or disconnect. The model list shows the newest available Astra, Sol, Terra and Luna releases. **Automatic** uses the newest available Sol for both drafting and review. If Sol is unavailable, GT Page uses the account default designated by OpenAI, then the first current model in catalog order. GT Page keeps a previously saved model until you change it. Cost labels compare relative token rates on [OpenAI’s rate card](https://help.openai.com/en/articles/12642688-chatgpt-rate-card-for-plus-pro-and-business). GT Page groups up to eight issues per request.

GT Page saves approved rewrites and no-fix decisions in an encrypted local cache across reloads and restarts. Reuse requires the same account, model setting, prompts, built-in check, flagged text, nearby excerpt and grading settings. GT Page checks each saved rewrite in the current paragraph before showing it. Entries expire after 30 days. The cache holds up to 2,048 results and uses at most 2 MiB on disk. Pausing automatic fixes, changing the model setting or disconnecting clears it.

Set the preferred model family for each feature in [src/library/chatgptDefaults.ts](src/library/chatgptDefaults.ts). Change `suggestedFixes` there to update the automatic choice for both drafting and review.

Edit [prompts/fixes.md](prompts/fixes.md) to change the drafting instructions and [prompts/review.md](prompts/review.md) to change how ChatGPT reviews and revises a fix. Run `pnpm dev` from the root to rebuild and launch after changing defaults or prompts.

## Saved rules and editors

Open the grade at the top right and choose **Manage rules** to turn previously saved checks on or off. Their suggestions appear alongside built-in checks and leave the reading grade unchanged.

The editor uses the full issue type for labels, highlights and disabled checks. For example, `english.adverb` and `custom.adverb` can be toggled independently. The editor adds the `custom.` prefix to each saved rule ID. The `hard` and `veryHard` threshold settings control `difficulty.hard` and `difficulty.veryHard`.

Rule source and metadata live in IndexedDB in your local profile. Custom checks run locally without calling a model. Clearing app or site data removes that profile’s saved rules.

The first active custom check loads Sucrase and QuickJS WebAssembly in a separate worker. Each evaluation has its own runtime with a 16 MiB heap limit, a 150 ms execution budget and a worker timeout. Detectors get plain text with line breaks between blocks. They have no browser, storage or network APIs. The editor accepts up to 20 rules, 16,384 UTF-16 units of source per rule, and 500 nonempty, single-line matches per rule. Custom checks skip documents over one million UTF-16 units and limit combined highlights to 1,000 matches and one million units. Failed checks are identified in **Manage rules**.

GT Page can still use a previously saved editor for local documents. Google documents use the built-in editor. The document menu offers **Undo editor change** and **Restore default editor** when available.

To recover from a broken customization, choose **View → Reload in Safe Mode** on desktop or append `?safe=1` to the [web editor URL](http://localhost:9463/?safe=1). Safe mode skips saved code and custom rules and pauses automatic fixes. On desktop, choose **View → Reload with Customizations** to turn them back on.

## Architecture

- The [desktop host](../desktop/README.md) loads bundled files at the stable `gtpage://app` origin. Opening the editor, writing and grading require no server. The desktop app starts a loopback listener at `127.0.0.1:9465` on demand for Google authorization and file selection or for ChatGPT and Pangram sign-in.
- The web app uses TanStack Start to serve the header, Library controls and default formatting toolbar in the initial HTML. These controls stay inert while the browser opens IndexedDB. Both apps mount the same [workspace](src/workspace/Workspace.tsx). React handles the controls and ProseMirror owns the editable DOM. Saved custom editors supply their own toolbar.
- The [integration registry](src/library/integrations.ts) belongs to one workspace. The web address bar and [paste handler](src/workspace/useDocumentLinks.ts) both use its `resolve` method. Each provider validates its own URLs and returns a canonical link without making a request. Only a matching link can be opened. The host handles cancellation and prompts for user actions.
- To add a provider, implement `DocumentSource` for local imports or `DocumentIntegration` for a connected service and register it in `createIntegrations`. Return a new draft, a saved draft ID or a live session from `open`. Return `prompt` to resume after a click. Honor the abort signal before publishing a result. Return the active source from `current` and keep credentials out of URLs, documents and editor props. The [GitHub adapter](src/library/githubIntegration.ts) opens public files anonymously. Authenticated GitHub requests go through the [desktop main process](../desktop/src/github.ts). The [Google Docs adapter](src/library/googleIntegration.ts) flushes a live session.
- The [Markdown importer](src/library/markdownIntegration.ts) runs after GitHub and Google Docs. It requests the public path without cookies, query parameters or fragments. If a direct request fails, the [retry handler](src/library/markdownDownload.server.ts) can read a direct Markdown file over HTTPS on port 443. It runs in Electron’s main process on desktop and on the server for the web app. It connects to a public IPv4 address, skips redirects and limits the response to 2 MB.
- All integrations work without a GT Page account. The [optional account sync contract](ACCOUNT_SYNC.md) describes how a future General Translation or self-hosted backend can provide cross-device access. There is no account sync service in this build.
- The default editor’s worker keeps a `gt-grader` session per editor and receives UTF-16 edits after the initial text snapshot. A settings change starts a fresh session. `src/grading/projection.ts` maps positions across marks and blocks, reusing unchanged text during ordinary typing. The editor shows local grades while sandbox rules finish and drops results for stale revisions.
- The same worker extracts prose from JSON and YAML values and loads the YAML parser on demand. The editor caches source ranges for unchanged blocks across edits. To bound work on large imports, it checks up to 256 structured blocks, with limits of 262,144 UTF-16 units per block and 524,288 total. Other prose remains eligible.
- Language-tagged Markdown fences load Shiki in a separate worker after the editor mounts. It loads grammars on demand and returns colors for both themes. ProseMirror decorations keep those colors out of the saved document, clipboard and Markdown export. Untagged, unsupported and oversized blocks stay editable as plain code.
- Configure plugins and scoring in `src/grading/analyze.ts` using the public `gt-grader` and `gt-grader/plugins` imports. Import `Issue` from `gt-grader/plugins` to type local plugin findings and `ReadabilityResult` from `gt-grader` to type the completed result.
- The host keeps the document library, persistence and recovery controls. Custom editor code must preserve the `PageProps` contract and save documents compatible with the host schema. It runs in a sandboxed iframe with a private message port. A saved editor can read and edit the document you open.
- An explicit file name lives in `doc.title`. When it is blank, the workspace derives the name from `doc.content`. All visible text, including optional Title blocks, lives in `doc.content`. When GT Page opens an older draft, snapshot or backup, it preserves the original title as an editable block. Saved editors that require the old format are skipped.
- [The document store](src/library/storage.ts) uses IndexedDB for local drafts and snapshots. Writing preferences and the custom build live in local storage. Desktop data stays in the app profile at `gtpage://app`, isolated from the browser and other profiles. Web data belongs to the current browser profile and origin. Avoid editing the same draft in multiple tabs. Back up important drafts before clearing app or site data.
- Katagami Text, Text Italic and Mono are served from [public/fonts](public/fonts) with the [SIL Open Font License](public/fonts/Katagami-OFL.txt). The page preloads regular Text. Vite serves the versioned WOFF2 files with a one-year immutable cache and allows the sandboxed editor to load them. If you replace a font, give it a new filename and update the CSS and any preload.
- The sample illustration is generated by `node scripts/landscape.mjs`.

## Interface language

GT Page ships only `en-US`. [General Translation](https://generaltranslation.com/en-US/docs/cli/v12/reference/formats/ts-js-files) reads the `src/*/messages.en-US.ts` catalogs. Edit the text there and preserve keys and named placeholders such as `{title}`. The workspace and sandbox import the catalogs locally and share formatting helpers in [locale.ts](src/editor/locale.ts). Drafts and custom code stay outside the catalogs.

[gt.config.json](gt.config.json) sets the source locale to `en-US` and leaves the list of translation targets empty. Run `pnpm check:i18n` to verify which files the GT CLI finds without credentials or uploads. Adding a language later also requires loading its catalogs in the app and sandbox.

### Writing error messages

Use [GT’s five-part checklist](https://github.com/generaltranslation/gt/pull/1412). Name the failed action in `whatHappened`. Explain `why` only when the cause is known. Add `reassurance` when you can say what is still safe. Give a concrete `fix`, a `wayOut` if the reader can continue another way, or both.

Keep each field a complete sentence in a plain `*Errors` group in the feature’s `messages.en-US.ts`. For example, when a save fails because storage is full and the draft is still open, you can write

```ts
export const draftErrors = {
  quota: {
    whatHappened: 'Your draft didn’t save.',
    why: 'Local storage is full.',
    reassurance: 'Your edits are still in the editor.',
    fix: 'Free up space before making more edits.',
    wayOut: 'Download a copy before closing GT Page.',
  },
} as const satisfies ErrorCatalog;
```

Use `formatErrors` in the feature’s `errors.ts` to assemble the sentences. Fill named placeholders once with `formatMessage`. Throw a `UserError` for messages intended for the reader. When catching an unknown exception, use `userMessage(error, fallback)` with a catalog fallback for that action. Browser and provider exceptions can contain private data.

Run `pnpm check:errors` in `apps/page` for a focused check. It runs during lint and flags missing fields, common vague phrases and inline error strings. Review the copy against the actual failure path, especially claims about saved work and actions the reader can take.

## Checks

Run `pnpm check` and `pnpm check:package` at the workspace root to check all apps and the independent grader packages. For individual web and shared editor checks after building the grader, use these commands from `apps/page`.

```sh
pnpm lint
pnpm check:i18n
pnpm typecheck
pnpm test
pnpm build
pnpm preview
```

The baseline comes from [generaltranslation/gt at 035431b3](https://github.com/generaltranslation/gt/tree/035431b38928eaa60a488602e414067fa43cb533). This app uses the same versions of Oxlint, its type-aware engine and Oxfmt, with browser and React rules for the app. Lint also checks module boundaries, icon imports, [default dialog actions](tests/dialogs.test.ts), [picker selection and shared motion](src/editor/surfaces.css), and formatting. Use `pnpm lint:fix` to apply safe fixes or `pnpm format:fix` for formatting alone. See [AGENTS.md](AGENTS.md) for module ownership and the [UI skill](.agents/skills/gt-page-ui/SKILL.md) for icons, dropdowns and sidebars.

The web preview runs on [port 9464](http://localhost:9464/) with separate browser storage. The dev and build scripts generate `public/vendor.js` locally. After adding imports for new sandbox icons, rebuild the desktop app or restart the web development server.

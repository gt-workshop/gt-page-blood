# GT Page for desktop

> **This is the original version of the app, with Electron.** It stays as the reference for [the product, which is written in Blood](../../README.md), and doesn't change any more. Put `original:` before the commands on this page that run in the workspace root: `pnpm original:dev`.

Use Node.js 26.15.1 and pnpm 12.29.0 in the [repository root](../..).

```sh
pnpm install --frozen-lockfile
pnpm dev
```

The first launch downloads the pinned Electron binary. After that, `pnpm start` opens the built app without a rebuild. Run `pnpm dev` again after source changes. `pnpm build:desktop` builds without launching a window. For the shared editor with hot reloading, use `pnpm dev:web` and [open localhost](http://localhost:9463/).

## Make a standalone app

Run `pnpm package:desktop` for the current computer. The unpacked app appears in `apps/desktop/dist/packages/`. It includes Electron, fonts, the renderer, grading workers and support for saved editors. It runs without a checkout, Node.js, pnpm or a web server.

The same command creates finished files in `apps/desktop/dist/downloads/`. To build a particular Windows or Linux download from a Mac, use the matching command below. Run one at a time because the builds share a staging directory.

| Target                  | Command                                     | Output                                                       |
| ----------------------- | ------------------------------------------- | ------------------------------------------------------------ |
| Windows x64             | `pnpm package:desktop --target=windows`     | `GT-Page-Windows.exe`                                        |
| Linux x64               | `pnpm package:desktop --target=linux-x64`   | `GT-Page-Linux-x64.AppImage` and `GT-Page-Linux-x64.deb`     |
| Linux ARM64             | `pnpm package:desktop --target=linux-arm64` | `GT-Page-Linux-arm64.AppImage` and `GT-Page-Linux-arm64.deb` |
| Mac, local architecture | `pnpm package:desktop` on macOS             | `GT-Page-macOS.dmg`                                          |

Open the Mac disk image, drag the **GT Page** icon to **Applications**, eject the image and launch the installed app. The Windows setup wizard installs for the current user, creates Start menu and desktop shortcuts and offers to open GT Page. Local Windows builds are unsigned unless a signing certificate is configured. On Ubuntu or Debian, open the `.deb` in your software installer. Save an AppImage in a permanent, writable folder, make it executable and open it. The first launch offers to add an Applications menu shortcut to that file.

The Mac disk image, Windows wizard, AppImage shortcut prompt and website install guides share the editor’s Katagami Text font and a dithered detail of [the Library of Celsus photographed by Hamdigumus](https://commons.wikimedia.org/wiki/File:Efes_Celsus_K%C3%BCt%C3%BCphanesi.jpg) ([CC0](https://creativecommons.org/publicdomain/zero/1.0/)). Windows loads the font privately for the wizard. The system package manager controls the appearance of the `.deb` installer.

These are local builds. On macOS, packaging uses the Xcode Command Line Tools to build a small launcher. The launcher and editor live in an ad-hoc signed app that includes a separately signed copy of Electron. Editing GT Page changes the outer app’s signature while the Electron process that accesses Keychain keeps its identity. Use the release command below for public downloads.

### Keychain in development

On macOS, `pnpm dev` and `pnpm start` use **GT Page Dev Safe Storage**. The standalone local package uses **GT Page Local Safe Storage**. Both keep using the same Library. They store encrypted ChatGPT and Pangram connections and cached fixes in separate `dev-credentials` and `local-credentials` folders under the existing user data directory. Releases keep using **GT Page Safe Storage** and the original files.

Connect each service once in each development mode you use. Rebuilding the editor should preserve those connections without a password prompt. Changing the Electron runtime itself can cause macOS to ask for approval again.

## Sign a macOS release

On the build Mac, install the **Developer ID Application** certificate and its private key. Keep the same Apple team, product name (`GT Page`) and bundle ID (`com.generaltranslation.page`) across releases so [macOS can recognize updates](https://www.electronjs.org/docs/latest/tutorial/code-signing#macos-apis-that-require-code-signing).

1. Find the full signing identity with `security find-identity -v -p codesigning`.
2. Run `xcrun notarytool store-credentials "gt-page"` once and follow the prompts to [store notarization credentials in Keychain](https://github.com/electron/notarize#usage-with-keychain-credentials). Keep secrets and private keys out of the repository.
3. From the workspace root, substitute your certificate name and run

   ```sh
   GT_PAGE_MAC_SIGN_IDENTITY='Developer ID Application: Your Company (ABCDE12345)' \
   GT_PAGE_MAC_NOTARY_PROFILE='gt-page' \
   pnpm package:mac:release
   ```

Electron Packager combines the Apple silicon and Intel builds into one universal app, signs the app and its helpers with the hardened runtime, submits the app to Apple for notarization and staples the ticket. The build checks the signature, ticket and Gatekeeper assessment. It also signs and notarizes the installer disk image. The finished DMG, updater ZIP and release index go to `apps/desktop/dist/release/`. A failed release stops without falling back to ad-hoc signing.

To check updates, connect ChatGPT and enable fixes in one signed release, quit, install the next signed release and confirm that automatic fixes resume without a new Keychain request. Test a paused account separately. If an older ad-hoc build created **GT Page Safe Storage**, macOS may ask for approval when the release first uses that item.

## Download from the web app

The Library button detects the browser's operating system. On Linux it selects the AppImage unless the browser identifies Ubuntu or Debian. It uses CPU information when available to distinguish x64 and ARM64. Open `/downloads` for all available files, including builds for another computer. Unrecognized devices and missing downloads lead there too.

The local development and preview servers serve completed files from `apps/desktop/dist/downloads/` over loopback. Keep the files out of Git. To test the installers on their native systems, the [check workflow](../../.github/workflows/check.yml) runs on macOS, Windows and both Linux architectures. A manual run saves the Windows and Linux downloads as workflow artifacts.

For a deployment, publish the installers and the [signed Mac release](#sign-a-macos-release) and set the corresponding [web server runtime variables](../page/.env.example). Use direct HTTPS assets on `gt.page`, `downloads.gt.page` or a [GT Page GitHub release](https://github.com/generaltranslation/gt.page/releases) without credentials, query parameters or a fragment. For example, point `GT_PAGE_WINDOWS_DOWNLOAD_URL` at the published `GT-Page-Windows.exe`. Leave a variable unset to omit that file from the public list. Packaging never publishes files.

## Desktop updates

In an installed build, open **Settings → Check for updates**. You can also use **GT Page → Check for Updates** on macOS or **Help → Check for Updates** on Windows and Linux. The app checks after 15 seconds and every four hours. An offline background check stays quiet. Choose **Download update** in the toolbar or Settings and keep working. When the download finishes, choose **Restart to update**. Complete any pending saves, comments or pushes first. Debian may ask for permission to install the package.

Development, automated runs and ad-hoc Mac builds skip update checks. Use the signed Mac release to test installation through Squirrel.Mac.

### Publish an update

1. Increase the stable `version` in [package.json](package.json) before packaging a new desktop release. Keep both Linux formats for an architecture on the same release. For signed Windows releases, set `GT_PAGE_WINDOWS_PUBLISHER` at packaging time to the signing certificate’s publisher name so the installed app verifies the next installer’s Authenticode signature.
2. Upload each row together in a versioned directory or a single GitHub release. Keep these filenames. Publish the index last.

   | Platform    | Website installer                                         | Additional update files                         |
   | ----------- | --------------------------------------------------------- | ----------------------------------------------- |
   | macOS       | `GT-Page-macOS.dmg`                                       | `GT-Page-macOS-universal.zip`, `latest-mac.yml` |
   | Windows     | `GT-Page-Windows.exe`                                     | `latest.yml`                                    |
   | Linux x64   | `GT-Page-Linux-x64.AppImage`, `GT-Page-Linux-x64.deb`     | `latest-linux.yml`                              |
   | Linux ARM64 | `GT-Page-Linux-arm64.AppImage`, `GT-Page-Linux-arm64.deb` | `latest-linux-arm64.yml`                        |

3. Point the site’s `GT_PAGE_*_DOWNLOAD_URL` variables at the new **website installers**. In particular, change any legacy Mac ZIP URL to the DMG. The [update route](../page/src/routes/updates.$asset.ts) at `https://gt.page/updates/` resolves the index and Mac ZIP beside those installers. It never serves local files. The updater verifies SHA-512 against the index, so protect write access to both the site configuration and release assets.
4. From the previous installed build, check for updates, download, restart and confirm the new version in Settings. The Library and account connections should still be available.

## Write and save locally

- Use **File → New Document** (⌘N or Ctrl+N) or **File → Import Document** (⌘O or Ctrl+O). Import creates a local copy. Export from the document menu to write a separate Markdown or MDX file.
- Drafts, snapshots and rules live in IndexedDB. Preferences and saved custom builds use local storage. Both belong to the app’s stable `gtpage://app` origin in Electron’s GT Page user data directory. The browser and desktop Libraries are independent. Export important drafts before clearing app data.
- Only one instance owns the desktop Library. Opening the app again focuses the existing window. If a customization stops working, choose **View → Reload in Safe Mode**, or quit and run `pnpm start --safe`. Use **View → Reload with Customizations** to re-enable saved edits.
- See the [editor guide](../page/README.md) for formatting, history, writing rules and Markdown.

## Connections

Each connection has one button in the Library. After sign-in, **Connect Google Docs** becomes **Google Docs Settings**, for example. Use the settings for each service to manage or disconnect your account.

[Connect Pangram](../page/README.md#check-with-pangram) uses a public OAuth client, PKCE and a browser callback at `http://127.0.0.1:9465/pangram/callback`. On each sign-in, GT Page checks whether Pangram supports a Client ID Metadata Document and whether [the hosted document](https://gt.page/oauth/client.json) matches [the copy in the app](../page/public/oauth/client.json). If both checks pass, the document URL identifies GT Page and supplies the logo for consent. Otherwise, the app reuses the dynamic registration in `pangram-client` or creates one.

Existing connections keep their original client IDs for refresh and revocation. The main process stores the grant and automatic check preference with Electron safeStorage in `pangram.enc`. A startup hint in `pangram.startup` avoids unlocking the keychain to poll connection status. Opting in checks the active document, then each document as it is opened.

Manual and automatic checks share a rolling limit of 24 [Pangram detector](https://www.pangram.com/solutions/mcp) submissions per minute, independent of ChatGPT. A pending check is polled by task ID. The renderer receives only verified passage offsets and confidence levels. Automatic checks can reuse up to 64 successful results in memory for 24 hours, keyed by a digest of the projected prose. Entries with more than 1,024 ranges are skipped. A manual check refreshes the result. Signing out or quitting clears the cache.

For [WorkOS verification](https://workos.com/docs/authkit/connect/verified-clients), publish the document and logo first. Confirm the document returns HTTP 200 with `Content-Type: application/json`, a `Cache-Control` header and no redirects. Then [request verification](https://agentauth.com/#get-verified) for `https://gt.page/oauth/client.json`. AuthKit labels the fallback registration as unverified. A separate warning about the local callback remains even after approval.

ChatGPT sign-in belongs to the workspace. [Automatic writing suggestions](../page/README.md#suggested-fixes-with-chatgpt) use that connection and have their own consent setting. While sign-in is pending, the writer can cancel it from the Library. GT Page opens setup only after sign-in succeeds. The switch defaults to on, and suggestions start when the writer closes the window with it on. Pangram works the same way. Pausing suggestions keeps the account connected. Each new feature should check its own permissions and use the main process to make authenticated requests. Never pass tokens to the editor or a custom frame.

On macOS, GT Page unlocks a saved ChatGPT profile at launch only when automatic fixes were enabled under the same signing identity. For a paused connection, GT Page waits until you open **ChatGPT Settings**. For a disconnected profile or an older profile with no connection status, it waits until you choose **Connect ChatGPT**. The encrypted profile stays in `chatgpt.enc`. A separate `chatgpt.startup` file records only whether to resume and which builds can try. The app always checks the encrypted consent setting before requesting fixes.

The main process stores approved rewrites and no-fix decisions separately in `chatgpt-fixes.enc`. Lookups use hashes of the check, passage, context and grading settings. They work across reloads and restarts without refreshing tokens or fetching a model list. An expanded rewrite can include the exact phrase to replace. The cache expires entries after 30 days and evicts older results to stay within 2,048 entries and 2 MiB of encrypted data. Pausing, switching models or disconnecting clears it. If secure storage fails, fixes remain available in memory.

Public GitHub files and documentation links open anonymously in either app. Both apps can create, reopen, rename and edit [Google Docs](../page/GOOGLE.md) in Drive. Google sign-in and file selection use the system browser on desktop. The default registration opens Google directly. Set `VITE_GOOGLE_DESKTOP_CLIENT_ID` to use a Desktop OAuth client from your own Google project.

The desktop app also supports [GitHub accounts](../page/GITHUB.md). **Connect GitHub** opens GitHub’s verification page in the system browser. The [GT Page GitHub App](https://github.com/apps/gt-page) works without GitHub CLI. To override the built-in registration, set `GT_PAGE_GITHUB_CLIENT_ID` in `apps/page/.env.local` or the build environment to the public client ID of a GitHub App with device flow enabled.

Choose **GitHub Settings → Import repository** for a [workspace](../page/GITHUB.md#import-a-repository-as-a-workspace) with a searchable Markdown file tree. GT Page loads files as you open them and keeps edits local until you push or create a pull request. In **Repository settings**, choose a new writing branch for automatic pushes every five minutes, an existing branch with a schedule you choose, or an open pull request for manual pushes only.

The desktop app starts a listener on `127.0.0.1:9465` only when needed for a browser handoff. Keep this port available when connecting. It handles the ChatGPT and Pangram sign-in callbacks and serves the Google authorization and file selection pages. The editor communicates with the local ChatGPT service over the private app protocol. Only the main process handles OpenAI credentials and requests. It never hosts the editor or a document store. A busy port leaves offline editing and public imports available.

## Implementation

The [main process](src/main.ts) opens a sandboxed window on a private protocol. Its [asset handler](src/assets.ts) serves the [static Vite build](../page/vite.desktop.config.ts) from the application bundle. Both platforms mount [Workspace](../page/src/workspace/Workspace.tsx). Only the web route synchronizes the browser address bar. No hosted editor, local development server or account is involved at startup.

The preload exposes native File menu commands and a separate update subscription with fixed check, download and restart actions. Only the main editor frame can request these operations. An import passes the chosen file’s name and text to the shared importer. The renderer cannot request arbitrary file paths. Saved editors run in an opaque sandbox with a separate content security policy and communicate with the host through a private message port.

## Verify a build

```sh
pnpm check
pnpm check:package
pnpm smoke:desktop
node apps/desktop/tests/google.mjs
node apps/desktop/tests/pangram.mjs
pnpm bench:app --target both --runs 5 --check
```

The smoke test and benchmarks run in hidden windows using isolated profiles. The smoke test substitutes a local file and public Markdown responses, intercepts GitHub account requests and external launches, then checks multi-file pushes, scheduled saves, local pull request edits, grading and safe mode. It also tests consent, model selection, a stale reply, retry, Apply, Undo and pausing automatic fixes with a simulated ChatGPT account. The Google test runs both editors with simulated Google services. The Pangram test runs the real callback and grader with a simulated account and detector. The tests require a display and port 9465. To test an existing package, run `node apps/desktop/tests/smoke.mjs "/absolute/path/to/executable"`.

The [benchmarks](bench/README.md) check cold start, reopening, typing, grading and the results shown in both editors. They use temporary profiles and require no credentials.

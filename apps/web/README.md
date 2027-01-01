# The websites

This app builds [gt.page](https://gt.page/) and its docs out of the Blood packages, with [our compiler](../../tools/bloodjs/README.md). Every page is HTML that is written once, when the site is built. A page that does something loads a small script.

These commands work in this folder. In the root, `pnpm check web` checks this app, and `pnpm dev:web`, `pnpm build:web` and `pnpm preview` do the same as `dev`, `build` and `preview` here.

```sh
pnpm dev                 # gt.page at http://localhost:9463, built again after every change
pnpm build               # gt.page for the web, in dist/page
pnpm preview             # serves that, also at http://localhost:9463
pnpm dev:docs            # the docs at http://localhost:3012, and so on
pnpm check               # lint, types, production builds and tests
pnpm compare page /legal # the pages beside those of the original, see compare.ts
```

## How a site is built

[page/site.ts](page/site.ts) says what gt.page is made of, [docs/site.ts](docs/site.ts) does so for the docs, and everything in [build](build) works for any site:

1. [blood.ts](build/blood.ts) compiles the Blood packages into `dist/blood`. Code imports them as `#blood/site/site.js`, with their types.
2. [scripts.ts](build/scripts.ts) bundles what runs in a browser. `new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })` gets a file of its own. So does what a script only loads later, in one piece if the site names it in `later`. Small scripts go into the page, and load one of the others when somebody is about to use it.
3. [fonts.ts](build/fonts.ts) lets a page load 40 to 65 kB of a font instead of 300: the `letters` that the site names, without `light` ones if its styles don't ask for them. Anything else brings the whole font.
4. [styles.ts](build/styles.ts) puts the stylesheets of a page together, inside of its HTML, so that it can be drawn after one request. A page that says what `markup` it can ever show gets only the rules for that. The editor's page says what it shows `first`: the rules for that come before its body and all rules behind it, so a browser draws it when half of the HTML is there.
5. [output.ts](build/output.ts) writes the site in [Vercel's format](https://vercel.com/docs/build-output-api). Files that change have a hash in their name and are cached forever.

[serve](serve) answers requests on this computer by the same rules, so what works there works on Vercel. The fonts, pictures, stylesheets and guides are still those of the original in `apps/page` and `apps/docs`, apart from [rows.css](page/rows.css) and [far.css](page/far.css), which make a large library and a long document fast, and [opening.css](page/opening.css), without which Safari shows nothing until the script is there.

A page can have several versions: `has` says who gets one. [visitors.ts](page/visitors.ts) gives everybody the one that offers the installer for their computer. The build has to know the installers: those that were built on this computer, or those at the addresses in `GT_PAGE_MACOS_DOWNLOAD_URL` and [similar settings](../../packages/site/downloads/releases.blood). Without any, the pages say that there are no downloads yet.

## The editor

[page/editor.ts](page/editor.ts) starts the editor in a browser, and [page/editor-page.ts](page/editor-page.ts) has the HTML that a visitor sees until then.

A visitor waits for that HTML and for one script, which has what the first screen and the first keys need. Meanwhile [a small script in the HTML](page/early.js) asks for what else has to be there then: the fonts of the last visit, and the databases, which a browser on Windows needs 130 to 220 ms to make. `rest` and the worker that grades follow once the document is shown. [The guide to our packages](../../packages/AGENTS.md#how-the-app-fits-together) says how to decide what belongs where. So that the beginning stays small, [a test](test/first-load.test.ts) fails when it has grown by more than 3 kB with Brotli, and says which packages did that. [first-load.json](test/first-load.json) has the limit. If something new has to be there from the start, `node build.ts page && node test/first-load.test.ts --accept` raises it.

Somebody who was never here has no documents that they have to wait for, so they can write in that HTML at once. `page.opening_html` puts a blank page behind the frame, and [first-words.js](page/first-words.js) shows it when the browser says that it had no database yet. It knows only plain text. Once the script is there, [first_words.blood](../../packages/page/web/first_words.blood) types all of it into the first document in one go, and [a test](test/first-words.test.ts) makes sure that nobody notices, whatever they do in that moment. Everybody else sees the frame alone until the script is there.

[app/site.ts](app/site.ts) is the editor as the app on a computer, with the accounts that only the app has. Nobody gets that one: [tools/compare](../../tools/compare/README.md) shows it in a browser beside the original's app.

A text must not move when a font arrives. So [last-fonts.ts](page/last-fonts.ts) notes which fonts GT Page needed, and the next visit begins with them. Once a text needs a whole font, [fonts.ts](page/fonts.ts) uses it for all letters, because two fonts don't know how close their letters can stand.

A style that asks a font for something new, such as another `font-feature-settings`, needs it in the list in [subset.ts](build/subset.ts). A test says so.

## Signing in

`node build.ts signin` makes what the app on a computer serves to a browser at the end of a sign-in, in `dist/signin`.

## Beside the original

`pnpm compare page` loads every page here and in the original and compares everything on it, all styles and every pixel, at six widths, in light and dark. It also does what people do there, in `walks.ts`, and compares what the servers answer to unusual requests, in `answers.ts`. What differs is in `dist/compare`.

```sh
pnpm compare docs /page/writing --widths 360,1280   # only some of it
pnpm compare docs --browser webkit                  # or firefox, after `pnpm browsers` in the root
pnpm compare signin                                 # needs no server
```

For gt.page and the docs, the original has to run, as [compare.ts](compare.ts) says. To compare pages with installers, give both versions the same settings for them, and run the original at an address of its own with `--original`.

## Deploying

Each site is a project of its own on Vercel, and both take this folder. The commands are in [vercel.json](vercel.json) and the version of Node in [package.json](package.json), and both count more than what a project has set. So only these settings are left:

- **Connected Git Repository:** this one.
- **Root Directory:** `apps/web`, where the old sites had `apps/page` and `apps/docs`. Vercel includes the files outside of it unless somebody has turned that off.
- **Build machine:** any. The smallest has enough memory.
- **Environment Variables of gt.page:** the same as before, as in [.env.example](../page/.env.example).
- **Environment Variables of the docs:** `GT_PAGE_SITE=docs`, which is new. “Enable access to System Environment Variables” has to be on, because the docs learn their address from it.

The first build makes our compiler and takes about a quarter of an hour on the smallest machine, of the 45 minutes that Vercel allows. Vercel keeps that for a month, and the next builds take one to three minutes, unless the compiler has changed. A new branch begins with what `main` has kept. [A workflow](../../.github/workflows/vercel.yml) builds both sites as Vercel does every week, because Vercel's image and its program change without us.

**The day of the change.** New settings count from the next deployment on, and what is online stays until one has succeeded. So change both projects, look at the preview of a branch, and then merge. Both builds take the quarter of an hour, because `main` can't use what a branch has kept. Visitors keep their documents and settings: the address is the same, and so are the databases in IndexedDB and the names in `localStorage`. The old version can read what the new one has saved, should you have to go back. A page that was open all the time goes on saving, and asks for a reload once it needs a part that only the old site had.

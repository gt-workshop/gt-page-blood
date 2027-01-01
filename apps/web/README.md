# The websites

This app builds [gt.page](https://gt.page/) and its docs out of the Blood packages, with [our compiler](../../tools/bloodjs/README.md). Every page is HTML that is written once, when the site is built. A page that does something loads a small script.

These commands work in this folder. In the root, `pnpm check web` checks this app, and `pnpm dev`, `pnpm build:web` and `pnpm preview` are the same as here.

```sh
pnpm dev                 # gt.page at http://localhost:9463, built again after every change
pnpm build               # gt.page for the web, in dist/page
pnpm preview             # serves that, also at http://localhost:9463
pnpm dev:docs            # the docs at http://localhost:3012, and so on
pnpm check               # lint, types, production builds and tests
pnpm compare page /legal # the pages beside those of the original, see compare.ts
```

## How a site is built

[page/site.ts](page/site.ts) says what gt.page is made of, and everything in [build](build) works for any site:

1. [blood.ts](build/blood.ts) compiles the Blood packages into `dist/blood`. Code imports them as `#blood/site/site.js`, with their types.
2. [scripts.ts](build/scripts.ts) bundles what runs in a browser. `new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })` gets a file of its own.
3. [styles.ts](build/styles.ts) puts the stylesheets of a page together, inside of its HTML, so that it can be drawn after one request. A page that says what `markup` it can ever show gets only the rules for that.
4. [output.ts](build/output.ts) writes the site in [Vercel's format](https://vercel.com/docs/build-output-api). Files that change have a hash in their name and are cached forever.

[serve](serve) answers requests on this computer by the same rules, so what works there works on Vercel. The fonts, pictures, stylesheets and guides are still those of the original in `apps/page` and `apps/docs`.

## The editor

[page/editor.ts](page/editor.ts) starts the editor in a browser, and [page/editor-page.ts](page/editor-page.ts) has the HTML that a visitor sees until then. A page can have several versions: `has` says who gets one, such as someone on a Mac.

[app/site.ts](app/site.ts) is the editor as the app on a computer, with the accounts that only the app has. Nobody gets that one: [tools/compare](../../tools/compare/README.md) shows it in a browser beside the original's app.

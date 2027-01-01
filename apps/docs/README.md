# GT Page docs

> **This is the original version of the docs site, in TypeScript.** It stays as the reference for [the product, which is written in Blood](../../README.md), and doesn't change any more.

[content](content) holds the guides for GT Page and gt-grader. [apps/web](../web/README.md) builds the docs that people read from them, with the stylesheet and the pictures of this version.

```sh
pnpm original:dev:docs                                  # this version at http://localhost:3012
pnpm original:build:docs && pnpm original:preview:docs  # what it builds, at http://localhost:3013
pnpm dev:docs                                           # the product's docs
```

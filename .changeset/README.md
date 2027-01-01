# Releasing the grader

We use [Changesets](https://github.com/changesets/changesets) and the [General Translation release workflow](https://github.com/generaltranslation/gt/blob/main/.github/workflows/release.yml). The default grader bundles the language-independent engine and US English. The four packages `gt-grader`, `@gt-grader/core`, `@gt-grader/en` and `@gt-grader/en-us` share a fixed version and install independently. The workspace root, editor and documentation site stay private.

## Check a candidate locally

Use the pinned Node.js and pnpm versions and [Blood](../AGENTS.md#blood), in which the grader is written. From the workspace root, run the following read-only release checks. `pnpm check npm` covers only the grader and its packages. The last two commands query the public npm registry.

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm check:release-versions
pnpm release:plan
```

Review the package names, versions and access in the plan. To install candidates in a separate project, build the archives in sequence. All four are bundled from one build in `npm/build`.

```sh
out=$(mktemp -d)
pnpm --dir npm/grader pack --out "$out/gt-grader.tgz"
pnpm --dir npm/core pack --out "$out/gt-grader-core.tgz"
pnpm --dir npm/en pack --out "$out/gt-grader-en.tgz"
pnpm --dir npm/en_us pack --out "$out/gt-grader-en-us.tgz"
```

The [compatibility workflow](../.github/workflows/compatibility.yml) installs these archives in an isolated project, emits declarations under NodeNext, checks bundler resolution and exercises an async edit and retry. It compares the default grader with the same English configuration registered on the core. To reproduce a lane, use its Node version with `bash scripts/compatibility/check.sh "$out" 5.9.3` on Node 22, `6.0.3` on Node 24 or `7.1.2` on Node 26. The Node 26 lane downloads Playwright browsers and runs esbuild and Vite bundles in Chromium, Firefox and WebKit.

Use `pnpm bench:grader` to time five runs per document size after warmup. Each size uses a fresh process, repeated English sentences and all checks. Peak RSS includes Node.js, the input and the results. Compare results on the same machine. See the [evaluation protocol](../npm/grader/evals/README.md) for paired grading comparisons and independent evaluation.

## Publishing setup

`gt-grader`, `@gt-grader/core` and `@gt-grader/en` were first published by hand at `0.0.0`. Every push to `main` now runs the [release workflow](../.github/workflows/release.yml). With pending changesets, it opens or updates the release pull request without waiting for checks. Otherwise it runs the workspace, compatibility and performance checks for the same commit, then publishes any version that npm does not have yet.

The workflow uses GitHub OIDC and the built-in GitHub token, so it needs no npm token. It depends on these settings:

- GitHub Actions can create pull requests, and the `release` environment accepts deployments from `main` only.
- Each package has an [npm trusted publisher](https://docs.npmjs.com/trusted-publishers/) for this repository, `release.yml` and the `release` environment. A package owner signed in to npm can check with `npm trust list <package>` and add a missing one to a published package:

```sh
for package in gt-grader @gt-grader/core @gt-grader/en; do
  npm trust github "$package" --repo generaltranslation/gt.page --file release.yml --env release --allow-publish
done
```

A new configuration can expire if nothing is published with it within two days, so add it shortly before a release. Private repositories do not receive automatic npm provenance.

### Add a package

npm only accepts a trusted publisher for a package that exists. An owner of the `@gt-grader` scope creates it once with two-factor authentication. [Staging](https://docs.npmjs.com/staged-publishing/) it publishes an empty public `0.0.0-stage` placeholder. For `@gt-grader/en-us`, run this from the workspace root:

```sh
pnpm --dir npm/en_us pack --out /tmp/en-us.tgz
npm stage publish /tmp/en-us.tgz --access public
npm trust github @gt-grader/en-us --repo generaltranslation/gt.page --file release.yml --env release --allow-publish
```

Leave the staged version unapproved, because CI publishes the first real version. A trusted publisher expires if nothing is published with it within two days, so add it shortly before merging the release pull request. Until the package exists, `pnpm check:release-versions` stops the release before anything is published.

`pnpm run release` is a **live** publishing command for CI. It checks npm versions, builds and tests the packages, then runs Changesets with lifecycle scripts disabled for the final publish. This preserves the checked files when Changesets publishes the four packages concurrently. Local packing still runs each package’s prepack script. Other workflows keep Blood and our compiler between runs, but the one that publishes downloads and builds them afresh.

## Performance checks

The [performance workflow](../.github/workflows/benchmarks.yml) times grading, editing sessions and async plugins, and measures the memory a session holds. It runs the baseline and the new build alternately on the same machine. It fails when any scenario is more than 25% worse, then worse again in a longer second run. Pull requests compare with their base branch. Releases compare with the latest version on npm, so a failure stops publication.

To check a change locally, close other heavy programs and run `pnpm bench:compare --base origin/main` or `pnpm bench:compare --base npm:latest`.

If a slowdown is worth it, explain why in the changeset. Then run **Release** by hand on `main` with **accept-performance-regression** selected. Only the run that publishes needs this.

## Subsequent changes

Run `pnpm changeset` in a feature branch. Describe the user-visible change and include each affected package. Include `gt-grader` when its bundled core or English behavior changes. Changesets applies the highest requested bump to all four. App-only changes need no release note.

- Until 0.1.0, use a patch for every change and explain how to migrate from anything it breaks. The rules below apply from 0.1.0.
- Use a patch for compatible fixes. Keep exports, issue codes, result fields and UTF-16 offset semantics stable. Document any corrections to matches or scores.
- Use at least a minor for new features and intentional changes to scoring or thresholds. During 0.x, use at least a minor for breaking changes and explain migration, including replacements for removed issue codes. From 1.0 onward, breaking changes require a major.

On pushes to `main` with pending changesets, the action opens or updates a **[ci] release** pull request. Review all four changelogs and versions. Merging it triggers publication. If the release is partial, retry the original commit. If the npm version and Git tag disagree, verify the published artifact and reconcile the tag before retrying.

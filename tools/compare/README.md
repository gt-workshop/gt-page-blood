# Compare the new version with the original

Plays the same scenes in the original and in the new version of GT Page, in a real browser, and says where they differ. Use it for the screens you write.

```sh
pnpm compare:app               # all scenes
pnpm compare:app toolbar       # those whose name, or whose group's name, has that word
pnpm compare:app sidebar links # those that have one of these words
pnpm compare:app --list        # which scenes there are
```

The original has to answer at http://localhost:9464 (`pnpm build:web && pnpm preview`) and the new version at http://localhost:9463. Once per machine, install the browser with `pnpm --filter gt-page-desktop exec playwright-core install chromium-headless-shell`.

| Option                        | What it does                                                             |
| ----------------------------- | ------------------------------------------------------------------------ |
| `--new URL`, `--original URL` | Where the two versions are                                               |
| `--same`                      | Plays the original on both sides, to see whether a scene is steady       |
| `--full`                      | Says every difference instead of the first few                           |
| `--keep`                      | Keeps the picture and the text of every capture, even if nothing differs |
| `--pages 4`                   | How many browsers play at once, otherwise 4 to 10, as the load allows    |
| `--results DIR`               | Where pictures and texts go, otherwise `~/.cache/gt-page/compare`        |
| `--without ".real-page, nav"` | Leaves parts of the page out, such as those that aren't written yet      |
| `--unchecked`                 | Turns all writing checks off, as long as those aren't written yet        |

For each moment that differs you get a few lines, the paths of both pictures and a picture of the difference, in which every pixel that isn't the same is red. If a scene can't go on, because a button isn't there for example, you get a picture of that moment. The command fails if anything differs.

`node apps/web/build.ts page && node apps/web/serve.ts page --port 9471` and `--new http://localhost:9471` compare a build of your own, which doesn't change while you look at it.

## What is compared

Every pixel, the elements with their classes and attributes, the accessibility tree, the focus, the selection with the place of the caret, what is stored, the title, the address, requests to other machines, messages in the console, what was copied, downloaded files and opened windows. [noise.mjs](noise.mjs) is the one list of what is left out, and why.

## Writing a scene

Scenes are in [scenes](scenes), in one file for each part of the app. A file says what source files of the original it covers.

```js
{
  name: 'a new folder',
  stored: { documents: few() },
  async play({ click, type, press, capture }) {
    await click('button', 'New folder');
    await capture('asks for a name');
    await type('Recipes');
    await press('Enter');
    await capture('made');
  },
}
```

- **Before it opens.** `size: [1280, 800]`, `phone: true`, `theme: 'dark'`, `media: { forcedColors: 'active' }`, `system: 'windows'`, `address: '/?safe=1'`, and `stored` with `documents`, `versions`, `rules` and `settings`, in the form in which the original keeps them. [documents.mjs](documents.mjs) makes documents. `stored: { space: 120_000 }` leaves room for that many bytes, and `slow: true` shows the page before its program is there.
- **Steps** find things by role and name, as a person does. All of them are in [person.mjs](person.mjs). `{ in: ['dialog', 'Rename document'] }` says where to look if two things have the same name. [programs.mjs](programs.mjs) has what other programs copy, for `paste`.
- **Time.** The clock of the page stands still. After a step one second passes, in order and without waiting for it: timers, frames and animations that are due run one after the other, and each waits until the page is calm. `{ time: 0 }` shows what is there right after a step, and `wait(5000)` lets more time pass. There is no reason to sleep.
- **Chance.** Random numbers are the same each time, and random ids are numbered.
- **The world outside.** `sites` says what other addresses answer. Every address that isn't there is refused, and the capture says so. `hold(address)` keeps an answer back until `release(address)`, and `answer(address, { status: 503 })` gives another one from then on. An address may end with `*`.
- **Google.** `google: { files: [file('plan', 'Plan', …)] }` makes up an account with documents, which [google.mjs](google.mjs) keeps and changes as Google does. The original's build has no Google settings, so they are added to its program on the way. The new version needs them when it's built: `VITE_GOOGLE_CLIENT_ID=test-client VITE_GOOGLE_API_KEY=test-key VITE_GOOGLE_APP_ID=1234`.

## Scenes of the app

`app: {}` plays GT Page as the app on a computer, with the accounts that only the app has. The original then runs as its own build for the app, and its services are the original's own code from `apps/desktop/src`, with the clock of the page, a keychain and a browser that are made up, and the same made-up world outside. `github: { repos: [repo('ada/manual', { 'README.md': '# Manual' })] }` is GitHub with repositories, see [app/github.mjs](app/github.mjs).

These scenes can only be played with `--same` so far. The new version needs a program for tests that reaches the same servers.

## Changing the tool

`node --test tools/compare/test/*.test.mjs` breaks the original in small ways, one at a time, and expects each mistake to be found in the right places and nowhere else. Then play all scenes with `--same` a few times.

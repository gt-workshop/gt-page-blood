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
| `--pages 4`                   | How many browsers play at once                                           |
| `--results DIR`               | Where pictures and texts go, otherwise `~/.cache/gt-page/compare`        |
| `--without ".real-page, nav"` | Leaves parts of the page out, such as those that aren't written yet      |

For each moment that differs you get a few lines, the paths of both pictures and a picture of the difference, in which every pixel that isn't the same is red. The command fails if anything differs.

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

- **Before it opens.** `size: [1280, 800]`, `phone: true`, `theme: 'dark'`, `media: { forcedColors: 'active' }`, `address: '/?safe=1'`, and `stored` with `documents`, `versions` and `settings`, in the form in which the original keeps them. [documents.mjs](documents.mjs) makes documents.
- **Steps** find things by role and name, as a person does. All of them are in [person.mjs](person.mjs). `{ in: ['dialog', 'Rename document'] }` says where to look if two things have the same name.
- **Time.** The clock of the page stands still. After a step one second passes, in order and without waiting for it: timers, frames and animations that are due run one after the other, and each waits until the page is calm. `{ time: 0 }` shows what is there right after a step, and `wait(5000)` lets more time pass. There is no reason to sleep.
- **Chance.** Random numbers are the same each time, and random ids are numbered.
- **The world outside.** `sites` says what other addresses answer. Every address that isn't there is refused, and the capture says so. `hold(address)` keeps an answer back until `release(address)`.

## Changing the tool

`node --test tools/compare/test/*.test.mjs` breaks the original in small ways, one at a time, and expects each mistake to be found in the right places and nowhere else. Then play all scenes with `--same` a few times.

# Compare the new version with the original

Plays the same scenes in the original and in the new version of GT Page, in a real browser, and says where they differ. Use it for the screens you write.

```sh
pnpm compare:app               # all scenes
pnpm compare:app toolbar       # those whose name, or whose group's name, has that word
pnpm compare:app sidebar links # those that have one of these words
pnpm compare:app --list        # which scenes there are
```

The original has to answer at http://localhost:9464 (`pnpm original:build:web && pnpm original:preview`) and the new version at http://localhost:9463 (`pnpm dev:web`, or `pnpm build:web && pnpm preview`). Once per machine, install the browsers with `pnpm browsers`.

For each moment that differs you get a few lines, the paths of both pictures and a picture of the difference, in which every pixel that isn't the same is red. If a scene can't go on, because a button isn't there for example, you get a picture of that moment. The command fails if anything differs that isn't meant to.

- [Scenes](scenes/README.md): how to write one, also for the app with its accounts, how chance makes some up, and how a finger plays them on a phone.
- [The native window](native/README.md): the same scenes in the app's own window, which has no browser in it.
- [Other browsers](engines/README.md): both versions side by side in the engines of Safari and Firefox.
- [Measuring](measuring.md): how fast both versions are, and why.

| Option                        | What it does                                                                                       |
| ----------------------------- | -------------------------------------------------------------------------------------------------- |
| `--new URL`, `--original URL` | Where the two versions are                                                                         |
| `--same`                      | Plays the original on both sides, to see whether a scene is steady                                 |
| `--full`                      | Says every difference instead of the first few                                                     |
| `--keep`                      | Keeps the picture and the text of every capture, even if nothing differs                           |
| `--pages 4`                   | How many browsers play at once, otherwise 4 to 10, as the load allows                              |
| `--results DIR`               | Where pictures and texts go, otherwise `~/.cache/gt-page/compare`                                  |
| `--without ".real-page, nav"` | Leaves parts of the page out, such as those that aren't written yet                                |
| `--unchecked`                 | Turns all writing checks off                                                                       |
| `--fresh`                     | Plays everything in the original again, also what was kept                                         |
| `--random 50`                 | Plays that many [scenes that chance makes up](scenes/README.md#scenes-that-chance-makes-up)        |
| `--on phone`                  | Plays [with a finger](scenes/README.md#with-a-finger-on-phones-and-tablets) on a phone or a tablet |

The original hardly ever changes, so what it shows is kept in `~/.cache/gt-page/compare-original` and the next run only plays the new version. It's played again after a change of this tool, of the scene's file or of the original, and always before a difference is reported.

`node apps/web/build.ts page && node apps/web/serve.ts page --port 9471` and `--new http://localhost:9471` compare a build of your own, which doesn't change while you look at it.

## On GitHub's machines

```sh
git push origin HEAD
gh workflow run compare.yml --ref BRANCH                              # all scenes
gh workflow run compare.yml --ref BRANCH -f scenes="toolbar top-bar"  # those that have one of these words
gh workflow run compare.yml --ref BRANCH -f device="small phone"      # all of them with a finger
gh workflow run compare.yml --ref BRANCH -f random=300                # with 300 more on each machine that chance makes up
gh workflow run compare.yml --ref BRANCH -f measure=9                 # only measures how fast both versions are
gh run list --workflow compare.yml                                    # the numbers of the runs
```

One scene stands in quotes, with the name that a report gives it: `-f scenes='"sidebar › a new folder"'`.

Ten machines play a tenth of the scenes each. That takes about six minutes instead of an hour, and nothing of your computer. So play here what you work on, and everything there. It also runs every night for `main`, with a finger and in the other browsers too. Everybody's runs share GitHub's machines, so one may have to wait for its turn, above all on a Mac.

The page of the run has a table of all that differs, and a link to the same with its pictures, which your browser shows right away. The run fails if anything differs that isn't meant to. `gh run watch RUN --interval 60` waits for it, without using up the requests to GitHub that all of us share. `gh run view RUN --log-failed` shows the table in a terminal, and `gh run download RUN --pattern 'results-*'` gets the pictures as files.

The machines run Linux, with fonts for all scripts and with settings that let a browser behave as on a Mac ([browser.mjs](browser.mjs)). Apart from fractions of a pixel, the original shows the same on both systems, but for `keyboard › keys of a Mac on Windows do nothing` and `toolbar › text styles with the keyboard`, where the browser itself does something else on a Mac. `-f system=macos-latest` plays on Macs, of which GitHub has only five for us.

## What is compared

Every pixel, the elements with their classes and attributes, the accessibility tree, the focus, the selection with the place of the caret, what is stored, the title, the address, requests to other machines, messages in the console, what was copied, downloaded files and opened windows. [noise.mjs](noise.mjs) is the one list of what is left out, and why.

Some things differ on purpose:

- **Parts that load later.** The original loads each dialog when somebody asks for it. The new version shows its first screen sooner, and loads everything else in one piece right after it, so a dialog opens even if the connection is gone by then. Only who loses it in the moment in between reads that something didn't load: in the place of a dialog the same words as in the original, and for other commands, such as copying as MDX, a line at the bottom. Once the connection is back, “Try again” opens the dialog, and the line goes away by itself. [missing-parts.mjs](scenes/missing-parts.mjs) plays all of this.
- **The first words.** Somebody who was never here can write in the new version before its program is there, because its HTML has a blank page for them. In the original every key is lost until then. Everything else waits for the program in both versions, and so does everybody who was here before. [opening.mjs](scenes/opening.mjs) plays both.
- **Single scenes** say why with `differs`, and each run ends with a list of them.

## Changing the tool

`node --test tools/compare/test/*.test.mjs` breaks the original in small ways, one at a time, in Chrome and in both other engines, and expects each mistake to be found in the right places and nowhere else. Then play all scenes with `--same` a few times.

[The workflow](../../.github/workflows/compare.yml) builds both versions once with `--build`. Each machine gets these builds, plays its part with `--built --part 3/10`, and keeps what it found in `results.json` beside the pictures. [together.mjs](together.mjs) makes one report of all parts.

# Compare the new version with the original

Plays the same scenes in the original and in the new version of GT Page, in a real browser, and says where they differ. Use it for the screens you write.

```sh
pnpm compare:app               # all scenes
pnpm compare:app toolbar       # those whose name, or whose group's name, has that word
pnpm compare:app sidebar links # those that have one of these words
pnpm compare:app --list        # which scenes there are
```

The original has to answer at http://localhost:9464 (`pnpm original:build:web && pnpm original:preview`) and the new version at http://localhost:9463 (`pnpm dev:web`, or `pnpm build:web && pnpm preview`). Once per machine, install the browsers with `pnpm browsers`.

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
| `--fresh`                     | Plays everything in the original again, also what was kept               |
| `--random 50`                 | Plays that many scenes that chance makes up, see below                   |
| `--on phone`                  | Plays with a finger on a phone or a tablet, see below                    |

For each moment that differs you get a few lines, the paths of both pictures and a picture of the difference, in which every pixel that isn't the same is red. If a scene can't go on, because a button isn't there for example, you get a picture of that moment. The command fails if anything differs that isn't meant to.

The original doesn't change, so what it shows is kept in `~/.cache/gt-page/compare-original` and the next run only plays the new version. It's played again after a change of this tool, of the scene's file or of the original, and always before a difference is reported.

`node apps/web/build.ts page && node apps/web/serve.ts page --port 9471` and `--new http://localhost:9471` compare a build of your own, which doesn't change while you look at it.

## On GitHub's machines

```sh
git push origin HEAD
gh workflow run compare.yml --ref BRANCH                              # all scenes
gh workflow run compare.yml --ref BRANCH -f scenes="toolbar top-bar"  # those that have one of these words
gh workflow run compare.yml --ref BRANCH -f device="small phone"      # all of them with a finger, see below
gh workflow run compare.yml --ref BRANCH -f measure=9                 # only measures how fast both versions are
gh run list --workflow compare.yml                                    # the numbers of the runs
```

One scene stands in quotes, with the name that a report gives it: `-f scenes='"sidebar › a new folder"'`.

Ten machines play a tenth of the scenes each, and with all scenes also some that chance makes up, a few of them with a finger. That takes about six minutes instead of an hour, and nothing of your computer. So play here what you work on, and everything there. It also runs every night for `main`, and then all scenes play with a finger as well, each night on another device. All of us share twenty machines, so a run may have to wait for its turn.

The page of the run has a table of all that differs, and a link to the same with its pictures, which your browser shows right away. The run fails if anything differs that isn't meant to. `gh run watch RUN` waits for it, `gh run view RUN --log-failed` shows the table in a terminal, and `gh run download RUN --pattern 'results-*'` gets the pictures as files.

The machines run Linux. [browser.mjs](browser.mjs) has the settings with which a browser behaves there as on a Mac, and the workflow installs fonts for all scripts. What the original shows in all scenes has been compared on both systems, and apart from fractions of a pixel only two differ, in both versions alike:

- `keyboard › keys of a Mac on Windows do nothing`: a browser on a Mac makes text bold with ⌘B by itself, even if the page believes that it's on Windows. On Linux, nothing happens, as on Windows.
- `toolbar › text styles with the keyboard`: an arrow key opens a list on a Mac, and chooses the next entry on Linux.

`-f system=macos-latest` plays on Macs. They find the same, but GitHub has only five of them for us, and they take three times as long.

[The workflow](../../.github/workflows/compare.yml) builds both versions once with `--build`. Each machine gets these builds, plays its part with `--built --part 3/10`, and keeps what it found in `results.json` beside the pictures. [together.mjs](together.mjs) makes one report of all parts.

## Scenes that chance makes up

`pnpm compare:app --random 50` makes up fifty documents and what somebody does with each, and compares every moment. It finds what nobody has thought of. When something differs, the tool leaves out every step and every block that isn't needed to see it, and shows what remains:

```
random › 4711 › press Enter
  an MDX document, a window of 1280 × 800
  a block     {"type":"paragraph","content":[…]}
  a step      click at 12 % of the blocks, 99 % of its text
  a step      press Enter
  …
```

`pnpm compare:app "random 4711"` plays that scene again, as long as nobody changes what scenes are made of. What it finds deserves a scene of its own in [scenes](scenes) or a test of the package. A difference has to be there with a little more time between the steps as well: when a color has faded one frame later than in the original, nobody sees it. The documents and steps are made in [random.mjs](random.mjs).

Chance finds some things again and again that nobody has to mend, such as a text that jumps in the original. They stand in [known.mjs](known.mjs), with the reason, and count as “on purpose”.

## With a finger, on phones and tablets

```sh
pnpm compare:app toolbar --on phone               # scenes that a person plays with a finger there
pnpm compare:app --on "small phone" --on tablet   # all that make sense on a device, on two of them
pnpm compare:app --random 20 --on "wide tablet"   # what chance does there
```

[devices.mjs](devices.mjs) has the devices: an iPhone, a small phone with Android, and an iPad upright and on its side. Each scene that isn't about a computer or a window of some size plays there as it is. [finger.mjs](finger.mjs) does with a finger what the scene does with a mouse:

- A click is a tap, and the second button a long press. Nothing is hovered over. A selection begins with a long press on a word, and the handles at its ends do the rest. The wheel is a swipe, and `resize` turns the device.
- If something is in the library, among the notes or in the document's menu and that's closed, the person opens it first, and closes it to get at what is behind it.
- As long as somebody can write, a keyboard lies over the lower part of the page ([page/keyboard.mjs](page/keyboard.mjs)). The one of Android composes each word until it ends, and its keys don't say which ones they are ([android.mjs](android.mjs)).
- The browser shows for a moment what has been touched, so a picture waits for the end of that. `pointed` in a capture is what the finger touched last, which can look as if a mouse were over it.

Chance also swipes, pinches, marks text with the handles, writes on both keyboards and turns the device ([random-finger.mjs](random-finger.mjs)). What a device can't do, such as opening a menu with the second button, ends a scene in both versions at the same step. Such scenes count as the same, and `--full` lists them.

[known.mjs](known.mjs) has the reasons for what differs on a device and stays. A phone without a tool around it has more that nobody can play here: real suggestions above the keyboard, dictation, the handles themselves, and an address bar that comes and goes.

## In the engines of Safari and Firefox

All scenes play in Chrome, because only there a tool can stop the clock. In the other two engines, somebody does things by chance in both versions side by side, while time goes by as it does for people:

```sh
pnpm compare:engines                      # a minute in each, and with a finger on an iPhone and an iPad
pnpm compare:engines firefox --minutes 5  # five minutes in one
pnpm compare:engines iphone ipad          # only with a finger, in Safari's engine
pnpm compare:engines webkit 4711          # that walk again
```

Each walk has a library that chance makes up, and twenty things that somebody does in it: clicks, words and keys in the document, names, drags, files to import, and windows of another size. After each step both versions have five seconds to show the same. That's everything that scenes compare, apart from requests, the clipboard and what a screen reader gets. A busy computer can hold up one of the two, so only what differs three times in a row counts. Then the tool leaves out what isn't needed to see it, as above, and shows what remains.

What is known to differ in one of these engines has its reason in [engines/known.mjs](engines/known.mjs). A walk ends there, and doesn't count.

On an iPhone and an iPad, where every browser has Safari's engine, people tap, write, mark text, scroll and turn the device. [engines/devices.mjs](engines/devices.mjs) has what such a device tells a page, and what somebody does there.

Every night, two of GitHub's machines walk for five minutes at each of these places, always somewhere else, and the report has what they found. `gh workflow run compare.yml --ref BRANCH -f engines=5` does only that for a branch.

Those machines run Linux, which moves the edges of letters onto pixels. How far depends on what else a font has, and the new version first loads only parts of its fonts. So [engines/fonts.mjs](engines/fonts.mjs) brings it the whole ones there.

## What is compared

Every pixel, the elements with their classes and attributes, the accessibility tree, the focus, the selection with the place of the caret, what is stored, the title, the address, requests to other machines, messages in the console, what was copied, downloaded files and opened windows. [noise.mjs](noise.mjs) is the one list of what is left out, and why.

### What differs on purpose

- **Parts that load later.** The original has most commands from the start, and loads each dialog when somebody asks for it. The new version shows its first screen sooner, and loads in one piece right after it whatever isn't needed to go on typing. So a dialog opens even if the connection is gone by then, where the original says that it didn't load. Only who loses the connection in the moment in between reads something like that in the new version: the same words in the place of a dialog, and for other commands, such as copying as MDX, a line at the bottom. Once the connection is back, “Try again” opens the dialog, and the line goes away by itself. [missing-parts.mjs](scenes/missing-parts.mjs) plays all of this.
- **The first words.** Somebody who was never here can write in the new version before its program is there: its HTML has a blank page for them, and the program takes over what is on it. In the original they see the frame alone until then, and every key is lost. Only typing works that early. Whatever else somebody can do waits for the program in both versions, and so does everybody who was here before. [opening.mjs](scenes/opening.mjs) plays both.
- **Single scenes** say why with `differs`, and each run ends with a list of them.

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

- **Before it opens.** `size: [1280, 800]`, `phone: true`, `theme: 'dark'`, `media: { forcedColors: 'active' }`, `system: 'windows'`, `address: '/?safe=1'`, and `stored` with `documents`, `versions`, `rules` and `settings`, in the form in which the original keeps them. [documents.mjs](documents.mjs) makes documents: `few()` for scenes that are about something else, and `mixed()` with some of everything. `stored: { space: 120_000 }` leaves room for that many bytes. Its `raw` and `session` are texts that the browser keeps under their full names, for good and for the tab, such as the editor of somebody's own that [editor.mjs](editor.mjs) makes. `stored` can also be a function, which only runs when its scene is played. `installers: true` is a server that has the app for every computer.
- **Steps** find things by role and name, as a person does. All of them are in [person.mjs](person.mjs), also those for fingers, the wheel, dragging, files, input methods, a lost connection and a visit to another program. `{ in: ['dialog', 'Rename document'] }` says where to look if two things have the same name, and `{ in: ['frame', 'Custom editor'] }` looks into the frame of a saved editor. [programs.mjs](programs.mjs) has what other programs copy, for `paste`.
- **Time.** The clock of the page stands still. After a step one second passes, in order and without waiting for it: timers, frames and animations that are due run one after the other, and each waits until the page is calm. `{ time: 0 }` shows what is there right after a step, and `wait(5000)` lets more time pass. `sleep(600_000)` closes the computer for ten minutes: when it wakes up, everything that was due happens at once. A page that is loaded again goes on at the time at which the one before it stopped. Only the list of a native select opens without its fade, because the browser keeps that animation to itself. Animations that never end don't move, because how far they are only says how old their element is.
- **Chance.** Random numbers are the same each time, and random ids are numbered.
- **On purpose.** `differs: 'why'` is for a scene in which the new version is meant to be another one, for example because the original breaks there. It doesn't count as a difference, and each run ends with the reasons. `--full` shows how it differs, and a run says so when it doesn't any more. `without: '.stats-slot'` leaves out only some elements, and the scene says why.
- **The world outside.** `sites` says what other addresses answer. Every address that isn't there is refused, and the capture says so. Nothing ever leaves the machine, because the browser can only reach the two versions. `hold(address)` keeps an answer back until `release(address)`, and with `{ again: true }` only what waits already is answered. `holds: [address]` does it from the beginning, and `holds: ['scripts']` shows the page before its program is there. With `holds: ['later scripts']`, only those have arrived that the page itself names. `isCutOff: true` loses the connection right after the scripts that the page itself names, so what the program loads later is missing until `connect(true)`. `lacks: /\/rest-/` only keeps those scripts away whose address has that in it. `answer(address, { status: 503 })` gives another answer from then on, and `answer(address)` the first one again. An address may end with `*`.
- **Google.** `google: { files: [file('plan', 'Plan', …)] }` makes up an account with documents, which [google.mjs](google.mjs) keeps and changes as Google does. The original's build has no Google settings, so they are added to its program on the way. The new version needs them when it's built: `VITE_GOOGLE_CLIENT_ID=test-client VITE_GOOGLE_API_KEY=test-key VITE_GOOGLE_APP_ID=1234`. In scenes that say nothing about Google they are taken out again, so that Google knows neither version. Scenes of the app do that with `google: false`.

## Scenes of the app

`app: {}` plays GT Page as the app on a computer, with the accounts that only the app has. The original then runs as its own build for the app, and its services are the original's own code from `apps/desktop/src`, with the clock of the page, a keychain and a browser that are made up, and the same made-up world outside. `files` is what the app kept from the time before, and `isLocked: true`, `hasBrowser: false` and `hasPort: false` are a keychain that refuses everything, a computer without a browser, and a port that another program has. `restart()` quits the app and opens it again.

Each account has a server of its own that remembers what the page does. `play` gets it by the same name, and the scene tells it there what the person does in the browser: `await github.allow()`, `await chatgpt.deny()` or `await pangram.end()`. `kept: {}` says that somebody has signed in the time before. The app forgets GitHub and Google when it's closed, so scenes with GitHub begin with `connect(person)`, and those with Google with a click on "Connect Google Docs" and `await google.allow()`. Each server exports `AT`, its addresses for `hold` and `answer`.

- `github: { repos: [repo('ada/manual', { 'README.md': '# Manual' })] }`: repositories with branches, commits and pull requests, see [app/github.mjs](app/github.mjs).
- `chatgpt: { kept: {}, fixes: { really: '' } }`: models, and what ChatGPT writes for a marked text, see [app/openai.mjs](app/openai.mjs).
- `pangram: { kept: {}, finds: { 'A line to flag.': 0.95 } }`: which passages read as if a machine wrote them, and how certain that is, see [app/pangram.mjs](app/pangram.mjs).

`visit(address, async (tab) => { … })` opens an address in a browser tab beside the app. `tab` has the same steps and `capture`, and closes at the end. `visit(chatgpt.back())` shows the page at the end of a sign-in, `back({ error: 'access_denied' })` the one after saying no, and `visit(host.opened.at(-1), …)` what the app opened last, such as Google's window with files.

The menu above the window, updates and the offer to add a shortcut come from the app as well. `app: { updates: { current: '1.4.0', phase: 'ready', version: '1.5.0' } }` says how far an update is at the start, and `shortcut: '/home/ada/GT-Page.AppImage'` where the app is, if it offers to add itself to the computer's list of apps. With the step `tell` the app says more later: `await tell('menu', { type: 'new' })`. What the page asks the app for is in the messages of a capture.

The new version's app has a window of its own, which isn't a browser. So each run builds [apps/web/app](../../apps/web/app/site.ts) from your checkout: the same screens and accounts in a page that asks this tool for whatever a computer does, such as its keychain, its files and its browser. [app/ours.mjs](app/ours.mjs) answers, and [app/kept.mjs](app/kept.mjs) turns what the original's app kept into what the new version keeps. [app/computer.mjs](app/computer.mjs) is what both versions have in common. An account gets there with its services in `packages/page/web/app/app.blood`.

## The native window

```sh
pnpm compare:native            # all scenes that a native window can play
pnpm compare:native sidebar    # those whose name, or whose group's name, has that word
pnpm compare:native --list     # which scenes there are, and why some can't be played
```

GT Page in a native window has no browser in it: our own code finds the place of every element and draws it. This plays a scene in the original's app in Chrome and in such a window, which nobody sees, with the same steps and the same clock. For each moment that differs it says what is at another place or has another size, and where the pixels differ. Beside the three pictures, each such moment has the places of everything on both sides as text. `*.part.png` are the parts of those pictures in which something differs. At the end comes a table with the numbers of each group.

- **Places.** Only what somebody can see counts: texts, controls, pictures, and boxes with a background, a border or a shadow. If everything in a box has moved by the same amount, it's one line that names the box.
- **Pixels.** Letters and smoothed edges are never the same to the last bit, so only what somebody could see counts. [native/pictures.mjs](native/pictures.mjs) has the limits.
- **Messages.** Chrome draws the message beside a field with a mistake outside of the page. What it says is compared, and neither picture has it.
- **Copies.** What somebody has copied before a moment is compared too: the plain text letter for letter, and the HTML by what comes of it in an empty page, because Chrome writes all styles around a copied part into it, in words of its own. [native/copied.mjs](native/copied.mjs) has what counts there, and a moment that differs keeps both as text.
- **On purpose.** `native: { differs: 'why' }` in a scene is for one that is meant to look different in the window, and `native: { without: '.class' }` leaves elements with that class out. What [noise.mjs](noise.mjs) has for a large library counts here too.
- **Another way there.** `native` can also have anything else of a scene that has to be different in the app, such as `native: { system: undefined }` or a `play` of its own. With `byLink(scene)` of [google.mjs](google.mjs), a scene that begins with the address of a Google document begins with its pasted link there.
- **Around the page.** Chrome has a toolbar of its own, to which Tab goes after the last thing of a page. An app has none, and Electron goes straight on with the first thing, so here Tab does that in Chrome too.
- **Contrast themes.** With `media: { forcedColors: 'active' }` Chrome has one of two fixed themes, the one for dark pages if the scene also says `colorScheme: 'dark'`. The window gets the same colors, see [contrast.blood](../../packages/page/native/trial/contrast.blood). [contrast.mjs](scenes/contrast.mjs) has scenes about that, and `--contrast dark` plays all others with such a theme too.
- **Only in a browser.** Scenes about a phone, a saved editor, an address, parts of the program that load later or Google's own windows are left out, and so are those that say why with `native: { needs: 'why' }`. `--list` has all the reasons.

`--random 20` plays scenes that chance makes up here too, and `"random 4711"` plays that one again, as above. What somebody does in them depends on what is in the page, so the original plays first. Each click, key and drag is noted there, with its points and with how far everything was scrolled, and the window does the same again: see [native/random.mjs](native/random.mjs).

It only works on a Mac so far. The first run builds [the program](../../packages/page/native/trial) and plays everything in Chrome, which takes some minutes. What Chrome showed is kept, as above.

Four of GitHub's Macs play all of it at once, for a branch that you have pushed, and every night for `main`:

```sh
gh workflow run compare-native.yml --ref BRANCH                            # all that a window can play
gh workflow run compare-native.yml --ref BRANCH -f scenes="sidebar looks"  # those that have one of these words
gh workflow run compare-native.yml --ref BRANCH -f scale=1                 # as on an ordinary screen
gh workflow run compare-native.yml --ref BRANCH -f scale=1.25              # as with 125% on Windows
gh workflow run compare-native.yml --ref BRANCH -f bars=true               # with scroll bars that stay
gh workflow run compare-native.yml --ref BRANCH -f contrast=dark           # as with a contrast theme on Windows
```

The page of the run has the table, what differs most often, and a link to the pictures. For each thing that differs, “Only this” says in how many moments there is nothing else, so these would look the same without it. “Hardly differ” counts the moments in which everything is at its place and fewer than 100 pixels are different, which nobody would notice. They still count as different. As long as much still differs, that alone doesn't make a run fail: it does when scenes weren't played, or when the program ended by itself.

The world outside is the same as in scenes of the app: the same servers with the same accounts, and the same made-up keychain, browser, menu and updates. [native/world.mjs](native/world.mjs) is a small server on this computer that stands for all of it. The window sends its real requests there, and asks it for what a computer does, so nothing ever leaves the machine. [world.blood](../../packages/page/native/trial/world.blood) has the questions, and [app.blood](../../packages/page/native/trial/app.blood) connects the accounts and the app around the page with it. An answer that a scene holds back keeps the window from being calm, so the server also says which questions it lets wait.

| Option                                   | What it does                                                            |
| ---------------------------------------- | ----------------------------------------------------------------------- |
| `--full`, `--keep`, `--pages`, `--fresh` | The same as above                                                       |
| `--results DIR`                          | Where everything goes, otherwise into `~/.cache/gt-page/compare-native` |
| `--without scroll-page,notes`            | Leaves elements with these classes out, with all that is in them        |
| `--program PATH --resources DIR`         | Plays with a program that is there already, and the files that it reads |
| `--build`, `--built`                     | Only builds what a run needs, or takes what is there already            |
| `--part 2/4`                             | Plays only the second quarter of the scenes                             |
| `--scale 1`                              | Draws so many pixels for each point instead of two, see below           |
| `--bars`                                 | Has scroll bars that stay and take room, as for somebody with a mouse   |
| `--contrast dark`                        | Plays all of it with this contrast theme, or with the `light` one       |

A Mac's own display has two pixels to a point, and most others have one. Windows can show everything larger, which makes 1.25 or 1.5 of it. Zooming in twice in the app's View menu makes 1.2 times as many, so 2.4 on a Mac. Most things are the same at each scale, but lines and letters are on other pixels, and what is rounded to whole pixels can have another size.

Each run keeps what it found in `results.json`, and [native/together.mjs](native/together.mjs) makes one report of several. [native/window.mjs](native/window.mjs) talks to the window. Anybody else can do that too: each order is a line of JSON, and [player.blood](../../packages/page/native/trial/player.blood) lists them.

## Measuring

```sh
pnpm measure:app                                  # everything, about two minutes for each run
pnpm measure:app typing                           # the parts whose name has that word
pnpm measure:app --new http://localhost:9471      # a build of your own
pnpm measure:app --on phone                       # as on a phone
pnpm measure:app --list                           # which parts there are
```

Measures both versions in the same browser, one after the other, and says what each needed and how they compare: a first visit, also on a slow line, later visits, typing in documents of 500, 10,000 and 100,000 words, opening one of 100,000 words, and memory. `--runs 9` takes more runs than three. Measure a real build and not the development server, because that one may be building while you measure. If your computer is busy, [a machine of GitHub's](#on-githubs-machines) isn't.

[`pnpm bench:app`](../bench/README.md) measures in the way of the original's own benchmark, with limits that ours has to keep. This tool says what is behind such a number: how long the processor worked, what went through the line, and how both grow with a document.

- **Times** are what somebody sees on the clock, so other programs on the machine make them longer. **Work** is the time in which the processor really worked for the page, which is steadier. Both versions take turns, so a busy machine is as busy for one as for the other.
- **A visit** ends when the first letter that somebody types is there. On a first one, that is in the HTML of the new version, before its program runs. A later one is the third with the same profile, so that the browser has kept what it compiled, and has a tab of its own. **A key** ends with the frame that shows its letter.
- **The servers make no difference.** A small one in between serves both the way the website's host does: HTTP/2, brotli, and files that the browser keeps. Bytes are what then goes through the line.
- **Memory** is what only the process of the page has, after it has been cleaned up.

`--on phone` measures visits and typing as on a phone: the page's own work takes four times as long as on your computer, or as often as `--slower 6` says, and visits come through the line of a busy mobile network. These are the numbers with which Google's Lighthouse stands for a phone. Work in the background, such as the writing checks, isn't slowed down. `gh workflow run compare.yml --ref BRANCH -f measure=9 -f device=phone` measures it on one of GitHub's machines.

`--save` keeps what the original needed in [original.json](original.json). Those numbers stand in for it when it isn't running. They belong to the machine on which they were taken, which the file names.

## Changing the tool

`node --test tools/compare/test/*.test.mjs` breaks the original in small ways, one at a time, in Chrome and in both other engines, and expects each mistake to be found in the right places and nowhere else. Then play all scenes with `--same` a few times.

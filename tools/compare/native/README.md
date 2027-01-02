# The native window

```sh
pnpm compare:native            # all scenes that a native window can play
pnpm compare:native sidebar    # those whose name, or whose group's name, has that word
pnpm compare:native --list     # which scenes there are, and why some can't be played
```

GT Page in a native window has no browser in it: our own code finds the place of every element and draws it. This plays a scene in the original's app in Chrome and in such a window, which nobody sees, with the same steps and the same clock. For each moment that differs it says what is at another place or has another size, and where the pixels differ. Beside the three pictures, each such moment has the places of everything on both sides as text. `*.part.png` are the parts of those pictures in which something differs. At the end comes a table with the numbers of each group.

## What is compared

- **Places.** Only what somebody can see counts: texts, controls, pictures, and boxes with a background, a border or a shadow. If everything in a box has moved by the same amount, it's one line that names the box.
- **Pixels.** Letters and smoothed edges are never the same to the last bit, so only what somebody could see counts. [pictures.mjs](pictures.mjs) has the limits.
- **Messages.** Chrome draws the message beside a field with a mistake outside of the page. What it says is compared, and neither picture has it.
- **The pointer.** An arrow, a hand, an I-beam or none at all. Only Electron tells what it is, so this is compared on Linux and Windows. After a drag, in a window behind others or with another size, and on a new page it counts once the mouse has moved.
- **Copies.** What somebody has copied before a moment is compared too: the plain text letter for letter, and the HTML by what comes of it in an empty page, because Chrome writes all styles around a copied part into it, in words of its own. [copied.mjs](copied.mjs) has what counts there, and a moment that differs keeps both as text.
- **On purpose.** `native: { differs: 'why' }` in a scene is for one that is meant to look different in the window, and `native: { without: '.class' }` leaves elements with that class out. What [noise.mjs](../noise.mjs) has for a large library counts here too.
- **Another way there.** `native` can also have anything else of a scene that has to be different in the app, such as `native: { system: undefined }` or a `play` of its own. With `byLink(scene)` of [google.mjs](../google.mjs), a scene that begins with the address of a Google document begins with its pasted link there.
- **Around the page.** Chrome has a toolbar of its own, to which Tab goes after the last thing of a page. An app has none, and Electron goes straight on with the first thing, so here Tab does that in Chrome too.
- **Contrast themes.** With `media: { forcedColors: 'active' }` Chrome has one of two fixed themes, the one for dark pages if the scene also says `colorScheme: 'dark'`. The window gets the same colors, see [contrast.blood](../../../packages/page/native/trial/contrast.blood). [contrast.mjs](../scenes/contrast.mjs) has scenes about that, and `--contrast dark` plays all others with such a theme too. None of this plays on Linux, where no desktop tells a page of such a theme.
- **Only in a browser.** Scenes about a phone, an address, parts of the program that load later or Google's own windows are left out, and so are those that say why with `native: { needs: 'why' }`. `--list` has all the reasons.

`--random 20` and `--random-google 20` play [scenes that chance makes up](../scenes/README.md#scenes-that-chance-makes-up) here too, and `"random 4711"` plays that one again. What somebody does in them depends on what is in the page, so the original plays first. Each click, key and drag is noted there, with its points and with how far everything was scrolled, and the window does the same again: see [random.mjs](random.mjs).

The window is one of the system that plays, and the original's page believes to be on that system too, so their shortcuts, scroll bars and fonts are those of a Mac, of Linux or of Windows. The first run builds [the program](../../../packages/page/native/trial) and plays everything in Chrome, which takes some minutes. What Chrome showed is kept for the next time.

On Linux and Windows, letters get their edges, their widths and their height from the desktop, and a browser that nobody sees has none. So there the Electron of the original's own app stands for Chrome, see [electron.mjs](electron.mjs). It comes by itself with the first run. You see its windows, and they share the clipboard and the mouse with the rest of the computer. So leave both alone meanwhile, and only one scene plays at a time.

## On GitHub's machines

Four of GitHub's Macs play all of it at once, for a branch that you have pushed, and every night for `main`. Four machines with Linux or Windows do the same when you ask for them:

```sh
gh workflow run compare-native.yml --ref BRANCH                            # all that a window can play
gh workflow run compare-native.yml --ref BRANCH -f system=Linux            # on Linux, or on Windows
gh workflow run compare-native.yml --ref BRANCH -f sample=1                # one scene of each group, for a first look
gh workflow run compare-native.yml --ref BRANCH -f scenes="sidebar looks"  # those that have one of these words
gh workflow run compare-native.yml --ref BRANCH -f scale=1                 # as on an ordinary screen
gh workflow run compare-native.yml --ref BRANCH -f scale=1.25              # as with 125% on Windows
gh workflow run compare-native.yml --ref BRANCH -f bars=true               # with scroll bars that stay
gh workflow run compare-native.yml --ref BRANCH -f contrast=dark           # as with a contrast theme on Windows
gh workflow run compare-native.yml --ref BRANCH -f heard=true              # as with a screen reader
```

Ubuntu asks for letters with colored edges, which the window can't draw yet. That setting is taken away there, and then both have gray ones, as on Debian and Fedora.

The page of the run has the table, what differs most often, and a link to the pictures. For each thing that differs, “Only this” says in how many moments there is nothing else, so these would look the same without it. “Hardly differ” counts the moments in which everything is at its place and fewer than 100 pixels are different, which nobody would notice. They still count as different. As long as much still differs, that alone doesn't make a run fail: it does when scenes weren't played, or when the program ended by itself.

## What somebody hears

With `--heard` somebody uses a screen reader in both, and what they hear is compared instead of what they see: every thing with its role, its name, its states and what is around it. Chrome says that over its protocol, and the window says what it has told the system, see [readers.blood](../../../packages/page/native/trial/readers.blood). Each moment that differs has both as text, where one thing is a line. It works for scenes that chance makes up too. [heard.mjs](heard.mjs) has the one list of what is left out, and why.

## The world outside

The world outside is the same as in scenes of the app: the same servers with the same accounts, and the same made-up keychain, browser, menu and updates. [world.mjs](world.mjs) is a small server on this computer that stands for all of it. The window sends its real requests there, and asks it for what a computer does, so nothing ever leaves the machine. [world.blood](../../../packages/page/native/trial/world.blood) has the questions, and [app.blood](../../../packages/page/native/trial/app.blood) connects the accounts and the app around the page with it. An answer that a scene holds back keeps the window from being calm, so the server also says which questions it lets wait. Films come from there as well, and the window plays them with the system's player after each step until they end, without a sound.

## Options

| Option                                   | What it does                                                            |
| ---------------------------------------- | ----------------------------------------------------------------------- |
| `--full`, `--keep`, `--pages`, `--fresh` | The same as [in the browser](../README.md)                              |
| `--results DIR`                          | Where everything goes, otherwise into `~/.cache/gt-page/compare-native` |
| `--heard`                                | Compares what a screen reader hears, instead of what somebody sees      |
| `--without scroll-page,notes`            | Leaves elements with these classes out, with all that is in them        |
| `--program PATH --resources DIR`         | Plays with a program that is there already, and the files that it reads |
| `--build`, `--built`                     | Only builds what a run needs, or takes what is there already            |
| `--sample 3`                             | Plays so many scenes of each group, spread over all that it has         |
| `--part 2/4`                             | Plays only the second quarter of the scenes                             |
| `--scale 1`                              | Draws so many pixels for each point instead of two                      |
| `--bars`                                 | Has scroll bars that stay and take room, as for somebody with a mouse   |
| `--contrast dark`                        | Plays all of it with this contrast theme, or with the `light` one       |

A Mac's own display has two pixels to a point, and most others have one. Windows can show everything larger, which makes 1.25 or 1.5 of it, and there the window has a display with so many. Zooming in twice in the app's View menu makes 1.2 times as many, so on a Mac `--scale 2.4` zooms the page. Most things are the same at each scale, but lines and letters are on other pixels, and what is rounded to whole pixels can have another size. With `--bars`, the list of text styles is 4 points wider than in Chrome: the original's Chromium keeps the room for a bar that it doesn't show there, and newer ones don't.

Each run keeps what it found in `results.json`, and [together.mjs](together.mjs) makes one report of several. [window.mjs](window.mjs) talks to the window. Anybody else can do that too, as [the random test of the window](../../../packages/page/native/test/window.test.mjs) does: each order is a line of JSON, and [player.blood](../../../packages/page/native/trial/player.blood) lists them.

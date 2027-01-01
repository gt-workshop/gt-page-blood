# Scenes

Each file here is a group of scenes for one part of the app, and says what source files of the original it covers. [The first page](../README.md) says how to play them.

## Writing a scene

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

- **Before it opens.** `size: [1280, 800]`, `phone: true`, `theme: 'dark'`, `media: { forcedColors: 'active' }`, `system: 'windows'`, `address: '/?safe=1'`, and `stored` with `documents`, `versions`, `rules` and `settings`, in the form in which the original keeps them. [documents.mjs](../documents.mjs) makes documents: `few()` for scenes that are about something else, and `mixed()` with some of everything. `stored: { space: 120_000 }` leaves room for that many bytes. Its `raw` and `session` are texts that the browser keeps under their full names, for good and for the tab, such as the editor of somebody's own that [editor.mjs](../editor.mjs) makes. `stored` can also be a function, which only runs when its scene is played. `installers: true` is a server that has the app for every computer.
- **Steps** find things by role and name, as a person does. All of them are in [person.mjs](../person.mjs), also those for fingers, the wheel, dragging, files, input methods, paper, a lost connection and a visit to another program. `{ in: ['dialog', 'Rename document'] }` says where to look if two things have the same name, and `{ in: ['frame', 'Custom editor'] }` looks into the frame of a saved editor. [programs.mjs](../programs.mjs) has what other programs copy, for `paste`.
- **Time.** The clock of the page stands still. After a step one second passes, in order and without waiting for it: timers, frames and animations that are due run one after the other, and each waits until the page is calm. `{ time: 0 }` shows what is there right after a step, and `wait(5000)` lets more time pass. `sleep(600_000)` closes the computer for ten minutes: when it wakes up, everything that was due happens at once. A page that is loaded again goes on at the time at which the one before it stopped. Only the list of a native select opens without its fade, because the browser keeps that animation to itself. Animations that never end don't move, because how far they are only says how old their element is. Films and the controls that the browser draws into them go by its own clock: `watch()` lets them run until no film moves any more.
- **Chance.** Random numbers are the same each time, and random ids are numbered.
- **On purpose.** `differs: 'why'` is for a scene in which the new version is meant to be another one, for example because the original breaks there. It doesn't count as a difference, and each run ends with the reasons. `--full` shows how it differs, and a run says so when it doesn't any more. `without: '.stats-slot'` leaves out only some elements, and the scene says why.
- **The world outside.** `sites` says what other addresses answer. Every address that isn't there is refused, and the capture says so. Nothing ever leaves the machine, because the browser can only reach the two versions. `hold(address)` keeps an answer back until `release(address)`, and with `{ again: true }` only what waits already is answered. `holds: [address]` does it from the beginning, and `holds: ['scripts']` shows the page before its program is there. With `holds: ['later scripts']`, only those have arrived that the page itself names. `isCutOff: true` loses the connection right after the scripts that the page itself names, so what the program loads later is missing until `connect(true)`. `lacks: /\/rest-/` only keeps those scripts away whose address has that in it. `answer(address, { status: 503 })` gives another answer from then on, and `answer(address)` the first one again. An address may end with `*`.
- **Google.** `google: { files: [file('plan', 'Plan', …)] }` makes up an account with documents, which [google.mjs](../google.mjs) keeps and changes as Google does. The original's build has no Google settings, so they are added to its program on the way. The new version needs them when it's built: `VITE_GOOGLE_CLIENT_ID=test-client VITE_GOOGLE_API_KEY=test-key VITE_GOOGLE_APP_ID=1234`. In scenes that say nothing about Google they are taken out again, so that Google knows neither version. Scenes of the app do that with `google: false`.

## Scenes of the app

`app: {}` plays GT Page as the app on a computer, with the accounts that only the app has. The original then runs as its own build for the app, and its services are the original's own code from `apps/desktop/src`, with the clock of the page, a keychain and a browser that are made up, and the same made-up world outside. `files` is what the app kept from the time before, and `isLocked: true`, `hasBrowser: false` and `hasPort: false` are a keychain that refuses everything, a computer without a browser, and a port that another program has. `restart()` quits the app and opens it again.

Each account has a server of its own that remembers what the page does. `play` gets it by the same name, and the scene tells it there what the person does in the browser: `await github.allow()`, `await chatgpt.deny()` or `await pangram.end()`. `kept: {}` says that somebody has signed in the time before. The app forgets GitHub and Google when it's closed, so scenes with GitHub begin with `connect(person)`, and those with Google with a click on "Connect Google Docs" and `await google.allow()`. Each server exports `AT`, its addresses for `hold` and `answer`.

- `github: { repos: [repo('ada/manual', { 'README.md': '# Manual' })] }`: repositories with branches, commits and pull requests, see [app/github.mjs](../app/github.mjs).
- `chatgpt: { kept: {}, fixes: { really: '' } }`: models, and what ChatGPT writes for a marked text, see [app/openai.mjs](../app/openai.mjs).
- `pangram: { kept: {}, finds: { 'A line to flag.': 0.95 } }`: which passages read as if a machine wrote them, and how certain that is, see [app/pangram.mjs](../app/pangram.mjs).

`visit(address, async (tab) => { … })` opens an address in a browser tab beside the app. `tab` has the same steps and `capture`, and closes at the end. `visit(chatgpt.back())` shows the page at the end of a sign-in, `back({ error: 'access_denied' })` the one after saying no, and `visit(host.opened.at(-1), …)` what the app opened last, such as Google's window with files.

The menu above the window, updates and the offer to add a shortcut come from the app as well. `app: { updates: { current: '1.4.0', phase: 'ready', version: '1.5.0' } }` says how far an update is at the start, and `shortcut: '/home/ada/GT-Page.AppImage'` where the app is, if it offers to add itself to the computer's list of apps. With the step `tell` the app says more later: `await tell('menu', { type: 'new' })`. What the page asks the app for is in the messages of a capture.

The new version's app has a window of its own, which isn't a browser. So each run builds [apps/web/app](../../../apps/web/app/site.ts) from your checkout: the same screens and accounts in a page that asks this tool for whatever a computer does, such as its keychain, its files and its browser. [app/ours.mjs](../app/ours.mjs) answers, and [app/kept.mjs](../app/kept.mjs) turns what the original's app kept into what the new version keeps. [app/computer.mjs](../app/computer.mjs) is what both versions have in common. An account gets there with its services in `packages/page/web/app/app.blood`.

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

`pnpm compare:app "random 4711"` plays that scene again, as long as nobody changes what scenes are made of. What it finds deserves a scene of its own here, or a test of the package. A difference has to be there with a little more time between the steps as well: when a color has faded one frame later than in the original, nobody sees it. The documents and steps are made in [random.mjs](../random.mjs).

`--random-google 50` makes up documents of Google Docs instead, which somebody writes in with the app while somebody else does the same: with suggestions, chips, pictures, tables and comments. `"random google 4711"` is one of them, and they are made in [random-google.mjs](../random-google.mjs).

Chance finds some things again and again that nobody has to mend, such as a text that jumps in the original. They stand in [known.mjs](../known.mjs), with the reason, and count as “on purpose”.

## With a finger, on phones and tablets

```sh
pnpm compare:app toolbar --on phone               # scenes that a person plays with a finger there
pnpm compare:app --on "small phone" --on tablet   # all that make sense on a device, on two of them
pnpm compare:app --random 20 --on "wide tablet"   # what chance does there
```

[devices.mjs](../devices.mjs) has the devices: an iPhone, a small phone with Android, and an iPad upright and on its side. Each scene that isn't about a computer or a window of some size plays there as it is. [finger.mjs](../finger.mjs) does with a finger what the scene does with a mouse:

- A click is a tap, and the second button a long press. Nothing is hovered over. A selection begins with a long press on a word, and the handles at its ends do the rest. The wheel is a swipe, and `resize` turns the device.
- If something is in the library, among the notes or in the document's menu and that's closed, the person opens it first, and closes it to get at what is behind it.
- As long as somebody can write, a keyboard lies over the lower part of the page ([page/keyboard.mjs](../page/keyboard.mjs)). The one of Android composes each word until it ends, and its keys don't say which ones they are ([android.mjs](../android.mjs)).
- The browser shows for a moment what has been touched, so a picture waits for the end of that. `pointed` in a capture is what the finger touched last, which can look as if a mouse were over it.
- Browsers give a tap that hits nothing to something nearby that listens for clicks. `listening` in a capture has the elements that do so without being controls ([listening.mjs](../listening.mjs)).

Chance also swipes, pinches, marks text with the handles, writes on both keyboards and turns the device ([random-finger.mjs](../random-finger.mjs)). What a device can't do, such as opening a menu with the second button, ends a scene in both versions at the same step. Such scenes count as the same, and `--full` lists them.

[known.mjs](../known.mjs) has the reasons for what differs on a device and stays. A phone without a tool around it has more that nobody can play here: real suggestions above the keyboard, dictation, the handles themselves, and an address bar that comes and goes.

# What is open

What somebody misses in GT Page today, or runs into when they go on with its code. Whoever mends something takes its entry out in the same commit. Whoever leaves something open puts one in, in one or two lines: what one notices, where it is, and what to do next.

In each part, what people notice most comes first. As far as anybody knows, nothing in the first two parts loses text of a document or ends the program. What differs from the original on purpose isn't here: it stands beside the code, and in [odd.mjs](doc/native/test/odd.mjs) and [known.mjs](../tools/compare/known.mjs) for what random tests meet.

## What the app can't do that the original can

On the website nothing is missing.

- An editor of their own that somebody has saved doesn't run, because it needs a browser. The app says so and opens the usual one. Next: show it in the web view that each system has, see [page/own](page/own).
- Some videos are only a link. On a Mac these are WebM, live ones, and those of servers that can't send a part of a file. Elsewhere they are those that the system can't play, and on Linux all of them without GStreamer. It would take a decoder that comes with the app, in [videos/native](videos/native).
- Keys for media do nothing while a video plays, and only a Mac has “Picture in Picture”. Elsewhere that needs a second window that stays in front of the others.
- What Chromium says in the person's own language is always English, such as “Please fill out this field.” in [view.native](view/native/texts.blood), and the names of kinds of things that a screen reader gets from [access.mac](access/mac/roles.blood) and [access.windows](access/windows/kinds.blood).
- **Windows:** the pointer stays an arrow where the original shows a hand that grabs, because the system has none. Next: make one from a picture, as Chromium does, in [hands.patch](../tools/ui/hands.patch).
- **Windows:** NVDA says some things in other words or not at all, such as “block quote” and “clickable”. It asks the original through IAccessible2, which [access/native/windows](access/native/windows) would have to offer beside UI Automation.
- **Linux:** emoji have the color of the text if the system's font for them is made of drawings (COLRv1), as on Fedora. Next: paint them as [colored.c](lines/native/windows/colored.c) does for Windows, and hand them to [pictures-linux.patch](../tools/ui/pictures-linux.patch).
- **Linux:** the bar with the menus has GTK's own colors with every theme whose name [gtk.blood](app/native/gtk.blood) doesn't know. The original asks GTK, which takes longer than all the rest of our start.
- **Linux:** the pointer doesn't say whether what somebody drags out can be dropped where it is. [x11_out.c](drops/native/linux/x11_out.c) and [clip_wayland.c](host/native/linux/clip_wayland.c) know, but [hands.patch](../tools/ui/hands.patch) has no such pointer.
- **Linux:** the window doesn't hear that nobody can see it, so GIFs go on. And with large letters on GNOME it opens in the usual size, because [Editor.open](app/native/editor.blood) learns of them only after that.
- **Mac:** a few commands that people can give keys of their own are missing, such as `selectWord:`, `scrollLineUp:` and the marks of Emacs. Such a key types its letter: [typing/own.blood](typing/own.blood).
- **Mac:** the Touch Bar suggests no words. Chromium asks the system for them itself. Next: the same in [app/native/mac](app/native/mac).

## What differs from the original by mistake

Only `doc.web` and `page.web` are about the website, all others about the app's window. The packages are in the order of [the guide](AGENTS.md#packages).

- **`typing`:** while the dictionary is open on a Mac (⌃⌘D), the page keeps its cursor. The original has none then, and what is selected is gray. Next: send `EV_BLUR` and `EV_FOCUS` from [tools/ui](../tools/ui) when the window's view loses and gets the keys. Videos and the panel for symbols can take them too.
- **`videos`, `host`:** on Linux the window stands still while another program is slow to give what is pasted or dropped, for 5 seconds a piece and without a limit in all, and while GStreamer closes a video. Next: one limit for `read_all` in [clip_wayland.c](host/native/linux/clip_wayland.c) and `take_parts` in [clip_x11.c](host/native/linux/clip_x11.c), and a thread for `forget` in [videos.c](videos/native/linux/videos.c).
- **`host`:** on Linux, under Wayland without a portal, GTK's own panel for files has letters one point larger than in the original, and no “Desktop” at its side. Perhaps only ours reads GNOME's settings there. Next: compare `gtk-font-name` in both: [chooser.c](host/native/linux/chooser.c).
- **`doc.web`:** with 100,000 words on a slow computer, one key in twenty takes longer than a frame. Next: give the writing checks only the blocks that have changed. [Measuring](../tools/compare/measuring.md) shows where the time goes.
- **`doc.native`:** where text runs from right to left, the arrow keys follow the order of its letters, and in Chrome what one sees. [move.blood](doc/native/moving/move.blood) would have to ask [lines](lines/moves.blood) for that.
- **`doc.native`:** in Khmer and Burmese, Chrome's arrow keys and Delete stop inside of a character where one letter stands below another. Ours take all of it, so Delete takes a letter more. Next: begin at `step_after` in [stops.blood](doc/native/moving/stops.blood).
- **`doc.native`:** in a document that can only be read, a screen reader doesn't hear which link has the focus, and a dialog doesn't give the focus back to it. Next: a `focus` in `access.live.Visit`, from `View.focused_link` in [links.blood](doc/native/view/links.blood), and `Opened.back` in [front.blood](view/native/front/front.blood).
- **`doc.native`:** after an undo at the very end, the page isn't scrolled to where it was. Next: keep what couldn't be scrolled, in `View.lay_out` of [drawing.blood](doc/native/view/drawing.blood).
- **`doc.native`:** random sessions with keys and mouse that nobody has tried still find rare places where the cursor ends up elsewhere than in Chrome, in about one of 50 with keys and one of 16 with the mouse. [sessions.mjs](doc/native/test/sessions.mjs) plays them. Only what is an oddity of Chrome's belongs in `odd.mjs`.
- **`updates`:** the lists only say how old a kernel may be. So the Electron app would take ours on Ubuntu 18.04 with its later kernel, where ours can't start. Next: a list of its own for it, in [other-installers.ts](../apps/native/build/other-installers.ts).
- **`view.native`:** after “Select All” in a dialog that is then closed, the original shows the whole page as selected, and ours nothing. Next: let a guest say which of its text lies between two places, for `Screen.all_text` in [copying.blood](view/native/selecting/copying.blood).
- **`view.native`:** while somebody selects, the pointer is always the one for text. In Chrome it is an arrow between letters. Next: take the line with `is_selecting` out of `Screen.cursor_now` in [looks.blood](view/native/looks.blood).
- **`view.native`:** on Windows and Linux, menus and tooltips end where our window does. In the original they have windows of their own. Tooltips are also black with KDE's Breeze, and on Windows their letters grow with the system's larger text: [tip.blood](view/native/front/tip.blood).
- **`styles`, `layout`:** some CSS that no page of ours has would look wrong: a `z-index` below 0, `display: contents` in a row, a `gap` in percent, `width: 100%` in a grid with several columns, and lengths in `cqi` for what appears below a resting pointer. Mend it once a style needs it.
- **`lines`:** in Malayalam the vowel of “ും” stands up to half a pixel too far right, and on Linux and Windows Bengali can have gaps in the line above its letters. [syllables.blood](lines/drawing/syllables.blood) knows the right places, but `ui` can't draw single signs of a font.
- **`lines`:** a letter in a paragraph of 50,000 words takes 9.5 ms, because all of its lines are broken again. Next: keep those before the letter.
- **`layout`:** on Windows at 100 and 125 %, the original has letters with gray edges once the library is longer than the window, and ours have colored ones. [gray.blood](layout/painting/gray.blood) would have to know the pictures that Chromium makes (`PaintArtifactCompositor::Layerizer`).
- **`ui`, `layout`:** on Ubuntu the letters of the original have red and blue edges, because the system asks for them. Ours have gray ones on every Linux, so they look a little less sharp there. Debian and Fedora ask for gray ones. Next: do in `ui`'s Linux files what [stripes-windows.patch](../tools/ui/stripes-windows.patch) does on Windows, with Skia's own filter for the stripes (`pack4xHToMask`), and set `Painter.has_stripes` in [painter.blood](layout/painting/painter.blood). First mend the line above: on Linux it would be seen in most documents.
- **`paint`:** a large WebP or PNG that moves takes up to 11 ms of the window's time for each frame. Next: read the next one beside the window, as [later.blood](paint/native/later.blood) does with photos. `Motion.go_on` in [moving.blood](paint/native/photos/moving.blood) is ready for that.
- **`paint`:** a drag of a large photo begins 50 ms late, and on Linux without a graphics card every drag out of the window 50 to 300, because `Window.picture` in [alone.blood](paint/native/alone.blood) opens a hidden window each time to paint what follows the pointer. Next: keep that window for the next drag.
- **`paint`:** very large letters shine for a moment through a menu that opens over them. `ui` can't make a group half seen, so [faint.blood](paint/faint.blood) works out each color.
- **`paint`:** PNGs that say their colors only in `gAMA` or `cHRM`, and photos with a printer's profile, look a little different. Next: read both in [photos](paint/native/photos).
- **`access`:** with thousands of documents the app is slow while a screen reader runs: with 10,000 it takes 97 ms until the row below the pointer is lit, and 11 with 1,000. `Layout.follow` in [again.blood](layout/again.blood) makes the plan of the whole screen again for one row.
- **`access`:** on Linux an answer waits for the next frame, so Orca says some letters twice on a computer without a graphics card. Next: a copy of what `access.live.Register` knows, for a thread of its own beside [linux.blood](access/native/linux.blood). Orca also doesn't hear that the window is put away or comes back: [news.blood](access/linux/news.blood).
- **`access`:** somebody who listens finds 100 notes on each side of what is seen, and the others once the window scrolls. All of them would make typing ten times as slow: `HEARD` in [notes.blood](page/native/notes.blood).
- **`page.web`:** if the connection breaks between two files of the code for Google Docs, what somebody asked of it never gets an answer. Next: `js.try_later` in the place of `js.later` in [google.blood](page/web/google.blood).
- **`page.native`:** while somebody pulls at the window's edge on a Mac, answers from the network and timers wait: [resizing.blood](page/native/resizing.blood).
- **`page.native`:** “Delete” in the menu takes a list with it once all of its text is selected, as the key does. In the original an empty first item stays. Next: take the text out as `put_composed` in [composing.blood](doc/native/editing/composing.blood) does, for `.Delete` in [clipboard.blood](page/native/clipboard.blood).
- **`app.native`:** on a Mac the lines of the Edit menu come as keys with Command. So they do nothing while an input method hasn't finished a word, and “Select All” selects as ⌘A does, without the look of the first block for what somebody types then. Next: let `dispatch_edit_action` of `ui` send something of its own for [Editor.tell](app/native/editor.blood), with a patch in [tools/ui](../tools/ui).
- **`app.native`:** on Linux the question before the app ends isn't tied to our window, so a click puts it behind, and a screen reader gets no answer as long as it is open. Next: do without `gtk_dialog_run` in [app.c](app/native/linux/app.c), and tell the desktop whose question it is.

## What the next person runs into

- `gt-grader` is larger than its version 0.0.1: 47 kB with gzip instead of 36. Before gzip it is 38 kB more, of which 15 come from an engine that is apart from its wrapper in [npm](npm), and 12 from what splits sentences.
- The first build takes minutes, and so does each one after a change to our compiler, because that is built from its source. Next: put the built one beside each release, for [bloodjs](../tools/bloodjs/README.md) to fetch.
- Most tests that need a window are skipped on Linux, because `ui` opens none there without a display. Only [every night](../.github/workflows/random.yml) plays them, with `xvfb-run`. [check.yml](../.github/workflows/check.yml) could do the same.
- [The random test of the whole window](page/native/test/window.test.mjs) sees whether the app ends, or makes something impossible of a document. It doesn't do the same in Chrome, as the tests of `doc.native` and `view.native` do with their parts.
- [compared.mjs](view/native/test/compared.mjs) passes over what has no height, and that is how both sides write down how far something is scrolled. So only the places of what is in it would show a mistake. Next: do that only for `places`.
- No test drags or pastes between the built app and other programs, and none reads what VoiceOver, NVDA or Orca say of it. [readers.test.ts](../apps/native/test/smoke/readers.test.ts) is a beginning: it asks the app on Linux as Orca does.
- What [every night's random tests](../.github/workflows/random.yml) find stands only on the page of the run. They also write an issue, once somebody switches issues on for the repository.
- GitHub's check takes half an hour, because the job `mac` in [app.yml](../.github/workflows/app.yml) compares the window with Chrome after it has built the app. Next: a job of its own.
- In `script`, `code` and `machine` need each other, and so do `syntax` and `pattern`. About 40 files would change.
- 28 files of the original's checks are still in `npm/en/src` and `npm/en_us/src`, and nothing uses them. They show what a merge of the original changes, and can go whenever somebody wants.

## What only a person can try

Tests know only made-up servers, and nobody watches or listens on GitHub's machines. Take a document that may get lost.

- **Google Docs**, in the app and on the website: open a document that another window shows at docs.google.com, and write in both at once. Each change shows on the other side within seconds, once and in its place. Close the lid in the middle of a sentence and come back: both end with the same text.
- **GitHub:** import a small repository, change a word and save it there. The draft pull request has this one change. **ChatGPT:** take a fix, sign out and start again: it stays signed out. **Pangram:** sign in with the browser and check a few paragraphs.
- **A Windows computer and a Linux desktop**, one with GNOME and one with KDE or X11: install the app, write, select with clicks and keys, pull a scroll bar, and go through the menus with Alt. Import, download and add a picture: each panel stays in front. Drag a paragraph into another program and one back.
- The same there at 125 or 150 %, with the system's larger text and, on Windows, with a contrast theme: letters are sharp, nothing is cut off, and one can tell what is selected, pressed or has the focus.
- **A touch screen** on both: a finger scrolls and the page slides on, a word that is held gets two handles and a small menu, and a tap just beside a small button counts for it. With Windows' keyboard, the end of a long document stays above it.
- **Japanese, Chinese or Korean**, on all three systems: the list of words stays at the cursor, and Enter takes the word without a new line. On the website too, in Chrome and Safari, far down in a very long document.
- **Logging out** in the middle of a sentence for Google Docs: the app asks first, also in GNOME's own dialog.
- **Listening**, with VoiceOver, Narrator (Ctrl+Win+Enter), NVDA and Orca (Super+Alt+S): write, go back by letters, words and lines, press the buttons beside the text, go through a table, and open another document. Each thing is said once, and the voice keeps up. Nobody has ever started Narrator.
- **A real iPhone and a real Android phone**, on the website: on a first visit over a slow line, type as soon as “Start writing…” shows. Nothing is lost or there twice, and the keyboard stays. Then take the keyboard's suggestions, dictate, swipe, pull the handles over several paragraphs, and turn the phone while writing.
- **On a Mac:** drag and paste to and from Notes, Mail, Word and Pages, dictate, take an emoji from its panel, tap a word with three fingers, make a note of a sentence with Services, let Edit, Speech read it, and move the window between two screens. All of it is as in any other app.
- **The first release:** signing with a Developer ID and notarizing, a certificate for Windows, npm, and Vercel. [apps/native](../apps/native/README.md#sign-a-release-for-the-mac), [.changeset](../.changeset/README.md) and [apps/web](../apps/web/README.md#deploying) have the steps.

## What is in the way of what comes next

[The guide](AGENTS.md#how-the-app-fits-together) says where people and agents who write in one document begin, and another account, block, mark or writing check. Besides that:

- **Whole repositories of Markdown.** The library is fast with 10,000 documents, and the tree with 20,000 files. Missing, in the original too: a search in what files say and not only in their names, files that are renamed, moved or deleted (`github.Edit` only knows a new text), a merge when somebody else has changed a file ([merge.blood](google/merge.blood) is half of it), and staying signed in. A push holds 50 files and 4 MB.
- **Several documents side by side.** A window has one, `page.State.editor.open`, which about 160 places read, and `view.native.Screen` has one guest with a cursor and a place to scroll to. The compiler won't name these places. A second window is easier: only `App.wait` in [run.blood](app/native/run.blood) listens to the first alone.
- **Writing together.** `View.show` gets the document before and after a change, but not how places moved (`doc.Mapping`), so a drag and the column for the next arrow are guessed anew. [worn.blood](doc/native/paper/elements/worn.blood) paints nothing for somebody else's cursor yet. `host.Net` gives an answer only as a whole, so a stream needs a service with a `next`, like [host.Visits](host/visits.blood).
- **Agents that use the window.** [person.blood](app/native/person.blood) says what is in it, clicks and types, but only in automatic runs. A door for others is a decision and little work.
- **iPhone, iPad and Android.** `ui` has hosts for them, and [fingers](fingers) has the gestures. To write: what `host.native` has for a Mac in 840 lines of C, a way back from signing in without 127.0.0.1:9465, and a layout for small screens. [systems](systems/systems.blood) says how to find the rules that nobody has thought through for them.
- **Another language, or another AI for fixes.** More than a thousand texts are constants, so there would be one build for each language. `chatgpt` has its prompts and limits beside the account, and has to be divided first.

## Mistakes of the original that ours repeats

They are there on purpose, because the original was the measure, and each can go as soon as somebody wants that. Tests and scenes compare with the original, so they have to hear of it then. “Styles” is a stylesheet of our own behind those of the original, as [rows.css](../apps/web/page/rows.css) is.

| What one notices                                                                                      | Where it is mended                                                                             | How large     |
| ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------- |
| In the light theme of the website, callouts, code, dialogs and Google's suggestions have lost colors  | Styles: `color-scheme: light` on `:root`                                                       | a line        |
| After “Cancel” in the dialog for a component's source on the website, what somebody types is lost     | [focus.blood](doc/web/input/focus.blood)                                                       | a line        |
| Shift+Enter does nothing, so a line break can only be pasted                                          | [base_keys.blood](doc/commands/base_keys.blood) and a new command                              | ten lines     |
| One broken document in a browser's storage keeps the whole library from opening                       | `saved` in [store.blood](library/web/store.blood). The app leaves such a one out               | a few lines   |
| When the checks can't be loaded there is no grade, and nothing says so                                | `is_hopeless` in [run.blood](grading/state/run.blood), and a text                              | a few lines   |
| `import` and `export` in MDX count as prose                                                           | `content_of` in [formats.blood](grading/text/formats.blood)                                    | a few lines   |
| “Bulleted list” does nothing at the top of a numbered list, and the other way round                   | `wrap_in_list` in [list.blood](doc/commands/list.blood)                                        | ten lines     |
| A text style does nothing with the cursor in a line with text and nothing selected                    | `set_style` in [styles.blood](page/editor/styles.blood)                                        | a line        |
| With a contrast theme, one can't see a switch or the chosen entry of a list                           | Styles: a border, and `forced-color-adjust: none`                                              | a few lines   |
| On a phone the document's name is cut to “R..”, and notes are behind the keyboard                     | Styles, and [page/web/notes](page/web/notes)                                                   | not looked at |
| On a touch screen the first tap on a link only puts the cursor there                                  | [page/editor/links](page/editor/links)                                                         | not looked at |
| What Google Docs hasn't got is gone when somebody leaves in spite of the question                     | [google/session](google/session) would keep it in the library                                  | larger        |
| The slider of the sentence difficulty loses the focus to “Accessible” after a step                    | `difficulty` in [rules.blood](page/editor/writing/rules.blood)                                 | a line        |
| Undo, Redo, Bold, Italic and Underline say ⌘ on Windows and Linux too                                 | [texts.blood](page/editor/texts.blood), with the names in [keys.blood](page/editor/keys.blood) | ten lines     |
| “Start writing…” stands over a text with a single line break and nothing else around it               | `surface` in [paper.blood](page/editor/paper.blood)                                            | a line        |
| Wide gaps behind something of Google's at the end of a line, where arrow keys stop twice              | Styles: `.ProseMirror img` without `.ProseMirror-separator`                                    | a line        |
| A main button that is off lights up below the pointer, and a link in a message is blue on black       | Styles: `.dark-button:hover`, and a color                                                      | two lines     |
| The context menu stays open when the window gets another size                                         | `resize` in [frame.blood](page/frame/frame.blood)                                              | a line        |
| When Pangram ends a session, the account is gone without a word                                       | `.Expired` in [settings.blood](pangram/state/settings.blood)                                   | a line        |
| A message names “Connect GitHub” where that button isn't, and only a tooltip says why an update waits | [github](github/texts.blood), [updates](updates/texts.blood)                                   | two texts     |
| A long document is one page on paper, and an unknown address says only “Not Found”                    | Styles, and `missing` in [document.blood](site/document.blood)                                 | small         |

## When something below ours gets a new version

- **Blood:** [the guide of our compiler](../tools/bloodjs/README.md#after-an-update-of-blood) has the order of it all. 0.0.30 is out, and we are on 0.0.28.
- **Chrome**, for tests and comparisons: [the guide](AGENTS.md#working-here) says how to raise it. Every night plays the next version too.
- **Electron**, once the original has a newer one: [dictionaries.mjs](segments/scripts/dictionaries.mjs) names the ICU that our words come from, and a test says when it has changed. [videos](videos) has the controls of Chromium as Electron 45 has them.
- **The original:** [how we follow it](ORIGINAL.md#when-the-original-changes), and [what has to move](ORIGINAL.md#before-it-can-go) before it can go.

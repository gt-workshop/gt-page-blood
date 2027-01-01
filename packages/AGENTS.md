# The Blood code

Read the Blood section of [the root instructions](../AGENTS.md) first. This page says what the packages are, how the app fits together and how to work here. [Blood in short](BLOOD.md) is about the language, which is newer than most models and search results, and about how it becomes JavaScript.

## Packages

| Package                                        | Holds                                                                                      |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `chars`                                        | Steps through the characters of a text, and tells their kinds                              |
| `json`, `yaml`                                 | JSON into types and back, and YAML as a tree with positions and the errors of npm's `yaml` |
| `texts`                                        | What people read: problems that say what to do next, numbers, dates, order of names        |
| `urls`                                         | Web addresses, read as browsers read them                                                  |
| `segments`                                     | Where the characters, words and sentences of a text begin and end                          |
| `typing`                                       | What the keys of a computer do in a text: moving, deleting, words                          |
| `fields`                                       | A text that somebody writes in a window, in one line or several, as Chrome has it          |
| `diff`                                         | What changed between two texts                                                             |
| `spelling`, `spelling.native`                  | Which words of a text are wrong, as a Mac says, and the line of dots below them            |
| `host`, `host.web`, `host.native`              | Services of the machine: requests, settings, secrets, files, clipboard, window, browser    |
| `doc`                                          | The document: nodes, marks, the schema, changes, selections, history and commands          |
| `doc.markdown`, `doc.html`                     | Documents as Markdown, MDX and HTML: files, copying and pasting                            |
| `doc.decorations`                              | Highlights and other marks over a document, which follow its changes                       |
| `doc.spelling`                                 | The wrong words of a document, and when to look for more of them                           |
| `doc.web`                                      | The view in which people edit a document in a browser                                      |
| `doc.native`, `doc.native.paper`               | The same view in a window, and what the document looks like there                          |
| `markdown`                                     | Markdown, GFM, front matter and MDX as a tree with positions                               |
| `highlight`                                    | Colors for code                                                                            |
| `highlight.regex`                              | Regular expressions as the grammars for code have them                                     |
| `highlight.web`, `highlight.native`            | Find them in a worker, and with the files of the app                                       |
| `script`                                       | JavaScript: a parser for MDX, and an interpreter for saved rules                           |
| `library`, `library.web`, `library.native`     | The documents on this machine: saving, versions, folders, links                            |
| `library.files`                                | Documents from the files that people have, and as files                                    |
| `library.native.electron`                      | Reads what GT Page kept on a computer when it was an Electron app                          |
| `github`, `google`, `chatgpt`, `pangram`       | What each connection does, without its screens                                             |
| `google.web`, `google.native`                  | Sign in to Google, in a page and with the browser of a computer                            |
| `installers`                                   | The files that install the app, and which of them suits a computer                         |
| `updates`, `updates.native`                    | New versions of the app: which ones it accepts, what happens until one runs, installing    |
| `grading`, `grading.web`                       | Grades the document in the editor with `grader`, and keeps the marks in place              |
| `rules`, `rules.web`                           | Runs people's own writing checks, and does that in a worker of a page                      |
| `grader.*`                                     | gt-grader                                                                                  |
| `view`                                         | A screen as a tree of typed elements                                                       |
| `view.dom`, `view.native`                      | Run a program with such screens in a page, and in a window                                 |
| `styles`                                       | Reads our stylesheets and works out how an element looks, for the window                   |
| `lines`, `lines.native`                        | Puts text into lines where Chrome breaks them, and measures it with the fonts of a window  |
| `layout`                                       | Where every element and every line of text goes in the window, as Chrome puts it           |
| `paint`, `paint.native`                        | What a window shows, as plain data, and the window that shows it                           |
| `paint.native.photos`                          | Reads the files of pictures, and brings them to the size in which they are shown           |
| `access`, `access.*`                           | What a screen reader finds in a window: what things are, their names and their states      |
| `drops.native`                                 | Lets the system move what people drag, from one program into another                       |
| `icons`                                        | Icons                                                                                      |
| `page`, `page.web`, `page.native`              | GT Page: its state, its messages and its screens, and how it starts in a page or a window  |
| `app.native`                                   | GT Page as an app on a computer: one copy at a time, its window, its menus, its updates    |
| `site`, `site.web`, `site.node`, `site.google` | The other pages of gt.page, what its server answers, and the page that signs in to Google  |
| `docs`, `docs.web`                             | The documentation: its guides, its search, and what its pages do in a browser              |
| `js`, `npm`, `npm.*`                           | What only JavaScript needs: bindings, and gt-grader's npm packages                         |

A package that only works in a browser is named after the one it serves, with `.web` at the end, and one that only works in an app on a computer ends in `.native`. One that ends in `.trial` is a small program that tests talk to. Everything else compiles both ways.

## How the app fits together

**Screens are written once.** `draw` makes a tree of elements from the state, and `on` changes the state for a message. `view.dom` shows the tree in a page, `view.native` in a window, and `view.Tree.to_html` writes it as HTML. Class names and styles are the original's, in the same CSS files.

```blood
pub fn draw(s: State, mut v: view.View<Msg>) -> () { .. }
pub fn on(mut s: State, move msg: Msg, mut c: view.Commands<Msg, Job>) -> () { .. }
```

**What nobody changed stays.** `draw` runs again for every message, and a page compares all that it drew with what it shows. That is cheap for a screen and expensive for a list that grows with what people have. Such a list and its rows are drawn with `keep`, and until `row` changes nobody draws, compares or asks that element again:

```blood
for row in list.rows { v.keep(.Div, "row", row.id, row, draw_row) }
```

`draw_row` is a function with a name, and Blood makes sure that it sees nothing but `row`. So `row` is a small struct with `Eq` that holds all that the element shows. Don't put a whole state in there, or anything that changes more often than what people see. A listener inside has only `row` too, so it sends a message and leaves the rest to `on`. An element can be kept inside of another one. Leave out `keep` for the few elements of a dialog or a toolbar, where comparing costs as much as drawing.

**What nobody sees costs nothing.** A browser also lays out and paints thousands of rows that are out of sight. Don't leave them out of the tree, because searching in the page and screen readers need them. Put them into groups, as `page.files.List` does in a large library: a `calm` part says with `--calm` how many rows it has, and `apps/web/page/rows.css` lets the browser skip it until it comes near. That number has to be right, because Safari doesn't keep what is in sight in its place when something above it gets another height. If it also says `v.fill_later()`, a page that has thousands of elements to make at once makes those inside of it a moment later, and the first rows are there sooner. A window leaves such a part empty until it comes near or until somebody needs what is in it, such as a screen reader, so its key has to be one that nothing else has. Whatever reaches out of a part, such as an open menu or a row that is dragged, would be cut off, so a part isn't calm as long as it has something like that. Where a group begins depends on the rows themselves and not on their number. Then a row that comes or goes changes one group and not all of them.

A document that is longer than about 15,000 words goes the same way, with `apps/web/page/far.css`. `doc.web.far` measures how much room each block takes, a few at a time, and lets the browser skip those that are more than two windows away. `page.web.notes` does that for the notes beside it, in groups, from 500 on. Two things follow for whatever works with such a document. To ask where something in a far block is, go through `doc.web.View`, which has that block laid out first. And what goes through a whole document, such as the marks of the checks, is there at once only for what people see: `doc.web` adds the rest in pieces, so that no key has to wait for it.

**Documents and folders change through `page.files.shelf.Shelf`.** It knows where each one is, so nobody has to go through all of them, and it counts the changes that someone can see in the list. The app lists thousands of files without reading them: an `Entry` always has the `Head` of its document, and a `body` only once somebody needs the text. So `Entry.whole` is the way to a document that can be saved or sent, and the compiler asks what happens while there is none.

**Nothing waits in `on`.** Work that takes time is a `Job`, a plain value. `perform(move job) -> Msg needs { host.Net, .. }` does it and answers with a message. `c.run(job)` starts one. `c.run_as(name, job)` also stops the last one with that name, and `c.stop(name)` only does that. Timers, focus, scrolling and menus are commands of `c` too. So the state changes in one place, and every feature can be tested without a page or a network. `on` doesn't know the time either: `page.State.now` is set before each message, and `provide { host.Moment(s.now) } { .. }` hands it to code that asks the clock.

**Features don't know the app.** `google`, `github`, `library` and the others hold types, plain functions that say which services they need, and state machines for what goes on for a while. Only `page` turns them into messages and jobs. Errors are typed (`fails { .. }`). What a person reads about them is a `texts.Problem`, in the feature's `texts.blood` with its other texts.

**`page` has a folder for each part of the window**: `page.frame` (bar, library, settings), `page.files`, `page.links`, `page.editor` with parts of its own such as `page.editor.links` and `page.editor.mdx`, `page.google`, `page.github` and `page.connections` for the accounts, `page.installer`, `page.update` and `page.shortcut` for the app itself, `page.own` for the rules and the editor that somebody made with an older version, and `page.ui` for the dialogs, menus and pickers that all of them share. A part has its own `State`, `Msg`, `on` and drawing functions. A new one adds a field to the state above it, a variant to the messages and one to `Job`. Then the compiler names every place that has to handle them. It can't know that a part also shows something, for `draw_parts`, follows what happens elsewhere, for `follow_all`, has a dialog, for `State.has_own_dialog`, or begins with something, for `Msg.Start`. Behavior that depends on the platform, such as menus and dialogs, is named in the tree (`v.behavior(..)`), and `view.dom` and `view.native` each do it their way.

**A browser loads the first screen alone.** Nobody gets to their documents before it is there, and on a slow line each kB is another 5 ms. Only somebody new, who has none, writes in the website's HTML until then, see [page/web/first_words.blood](page/web/first_words.blood). Once the document is shown, the rest follows in one piece, and [page/rest.blood](page/rest.blood) lists it. For something new, ask what people can do in the second in between:

- Whatever changes the text, opens another document or gives the focus to a field is there from the start, in the `on` of its part. Nobody waits to type, and the next keys would go to the wrong place.
- What only shows something belongs to the rest, in `on_rest` and `draw_parts`: most dialogs, menus, notes, the writing checks, the connections.
- What few people need, such as the colors of a language, Google Docs or an export, loads by itself with `js.try_later`.

Code that calls a function of the rest would bring it along with the first screen. So it sends a message, which `page.leave` passes on as soon as the rest is there, or it draws with `page.draw_rest`. `pnpm check web` fails once the first screen has grown by more than 3 kB, and says which packages did that. [first-load.json](../apps/web/test/first-load.json) has the limit, and says how to raise it.

**The document that was open last is there before the others.** Until they have come, `s.files.awaits_others` says so, the library shows only its first row, and `page.leave` also holds back what could be about them. New documents don't wait, and stay above the others.

**The document belongs to the editor.** `page.editor.State.open` has the `doc.Pool` with all nodes, the `doc.State` and everything that follows edits. The view asks for edits with `.Edit(transaction)`, and nothing else changes the document, except for commands through `page.editor.carry_out`. What an edit means for the library, the toolbar and the disk waits in `page.editor.settle` until the person has seen what they typed, and always comes before the next message of another kind. `page.editor.follow` comes after every message and opens what the library says is open.

**Natively, nodes that nobody holds are dropped.** Every edit makes new ones, so `page.editor.sweep` gives back the memory of those that neither the state nor the view of the document has any more, once in a few hundred edits. The window calls it as soon as the view has taken in a change, because the view compares what it shows next with what it showed before. Whatever has nodes somewhere inside derives `doc.Holder`, which names them, and the compiler refuses a state or a view with a part that forgot to. A message or a job can keep a node to compare it with another one, but what it reads later has to be in the state, because reading a node that is gone stops the program. A part with a `doc.Pool` of its own gives that one's memory back itself. `page.Person` sweeps after every message, and a hidden window after every change, so tests find out. In JavaScript nothing of this exists.

**The view of the document is a guest on the screen.** It draws itself into the element that `page.editor.DOCUMENT` names. `packages/page/web/document.blood` is where the program and that view meet in a browser: what the view shows, what it asks (`doc.web.Asks`), and what only it can do (`page.editor.Ask`). Each part of the editor adds a line there that calls its own file beside it. Highlights are sets in `Open.decorations`, in the original's order.

**A window does itself what a browser brings along.** In `view.native`, `focus` says what can have the focus and where Tab goes, `fields` puts the texts of `packages/fields` on the screen, `controls` has buttons, forms, choices and lists, `front` has dialogs, menus, windows beside a text and drags, and `bars` has those of what is scrolled. The system says whether these pass, as with a trackpad, or stay, and then `layout` leaves room for them. What somebody does becomes a `Happened`, and the program hears of it from the inside to the outside. Only when nobody has taken it does `Screen.go_on` let the window do its part, and what comes of that waits in `coming` until everybody has heard. So all of it happens in the order of a browser. A rule that doesn't need a page or a window belongs into `view/behaviors`, where `view.dom` asks for it too.

For something new, begin with what Chrome does. `packages/view/native/test` has lists of steps, such as keys, clicks and trees to show, and plays them with the same small program in Chrome and in a window that nobody sees. Both have to have the same focus, places and fields after each step, and the program has to hear the same. `walks.mjs` makes up pages and somebody who goes through them, and says at its top what is known to be different.

**Services** are in `host`, or in the feature that is alone in needing one. An app provides the real ones and a test provides made-up ones, such as `host.Net.Told([..])`. A service that is shared between jobs is `shareable`. One that the native app needs around its window goes into the group `Host` in [app/native/run.blood](app/native/run.blood), which everything on the way there asks for, and is provided in `main.blood` beside it: in `Computer` if every run has the same one, or in both `run` and `run_unseen` if an automatic run needs another.

**Another account** is a package like `pangram`, the smallest of them: its state, its texts, and its `Msg`, `Ask` and `Job`. `page` keeps the state in `page.State` and hands on the messages, and the job, the row and the dialogs go into `page.connections`. The page that ends its sign-in is an `Account` of `site`. The compiler asks for all of this except for the row, the dialogs and the `.Start`, so follow `pangram` through `page` for those.

**Another kind of block or mark** begins at the top of [doc/type.blood](doc/type.blood) or [doc/mark.blood](doc/mark.blood). They say which places the compiler names and which it doesn't. In the same way `Rule` in [grader/en/rules/rules.blood](grader/en/rules/rules.blood) leads to a writing check, `Syntax` in [markdown/markdown.blood](markdown/markdown.blood) to more of Markdown, and [script/machine/library/library.blood](script/machine/library/library.blood) to a function that saved rules can call.

**People and agents who write in one document** begin at `external_update` in [page/editor/linked/update.blood](page/editor/linked/update.blood). It makes an edit out of a whole new document, and leaves the cursor and what can be undone with the text that they belong to. Only Google Docs uses it. When somebody restores a version or takes a newer file from GitHub, `s.files.generation` rises and `page.editor.follow` starts the editor over, as the original does. Two tests hold that: "a version from before starts the editor over" and "a version that comes back shows the heading that someone went to". About 30 lines changed it in a trial. A function that `follow_all` calls reads what the library has into the pool of the editor and carries out `external_update`, and the editor remembers which `generation` it has taken over. If both sides have written something, [google/merge.blood](google/merge.blood) puts their versions together, character by character, and says where they don't fit. Only its names are Google's. It gives up as soon as one side has added or removed a block, so that comes next.

**Two who write at the same moment** would send each other steps, which [doc/transform/step.blood](doc/transform/step.blood) has, and not whole documents. Much of that is there: a step can be undone, moved behind the steps of somebody else (`Step.map`, with a `Mapping` that knows which of them cancel out) and joined to the next one, and nobody undoes an edit by accident whose `add_to_history` is false. Three things are missing, in this order. Steps need JSON as nodes, marks and slices have it: that of ProseMirror's `toJSON`, with positions in units of UTF-16, in which browsers and servers count. Natively a position counts bytes, and `from_units` needs the document that the step is for, so each is converted right before it is applied. Then, those that the server doesn't know yet go behind the ones that came in meanwhile, as in `prosemirror-collab`. And the cursors of the others are one more `Look` of [doc/decorations](doc/decorations/decoration.blood), beside `Incoming`.

**What only the app has** is behind `page.is_app()`, which the website's build knows to be false, so that its JavaScript doesn't have that code. Work that needs the app's own services, such as the keychain, is a `page.shell.Job`, which only the app's shell does. An account's is a `page.Job.Account`.

**Time and chance** come from `std.sys.Clock` and `std.sys.Random`, never from JavaScript directly, so that tests can set them.

**The original decides.** `apps/page`, `apps/desktop` and `apps/docs` hold the version in TypeScript. Behavior, texts, limits and timing have to be the same, down to the order of what happens. Port its tests along with the code. Where it uses a library, port what the app needs of that library and compare with the real one on many inputs, including random ones. Such a package gets a `LICENSE` file with the library's. [Before the original can go](ORIGINAL.md) says what still takes something from it.

## Working here

- `pnpm alone doc` checks, lints and tests one package by itself, natively and as JavaScript, with the last committed version of everything it uses. `pnpm alone doc test` is one step (`check`, `lint`, `test`, `js`). `pnpm alone page,view` takes the working files of both. `pnpm alone doc blood test 'doc.*' -k split` runs any command there, and `pnpm alone doc bloodjs build doc --emit js --fast -o out` builds JavaScript. Changes to `tools/bloodjs` and `tools/ui` count once they are committed. After a change that reaches many packages, `pnpm check:changed` runs what it can break, in all of them. [The root instructions](../AGENTS.md#checks) say more about the checks. Each of these needs up to 3 GB of memory, so only as many run at a time as the computer has room for, and the others wait for their turn.
- `ALONE=page node apps/web/serve.ts page --watch --port 9471` shows the website at localhost with your working files of `page`, and loads it again after each change. When a build fails, it goes on showing the last good one and says why in the terminal.
- Each agent that writes code has a checkout of its own, on its own branch. Run `pnpm install --frozen-lockfile` there first. Stay in your own packages, commit each step that works to your branch, and take what others have finished with `git merge origin/main`. Whoever gave you the task merges your branch.
- Several people can also share one folder. Then commit only your own packages, `git add packages/doc && git commit -m ".." -- packages/doc`, and push with `git push origin main`. Never stash, reset, switch branches or rebase there, and never `git add -A`. If Git says that its index is locked, try again. If the push is refused, run `git pull --no-rebase --no-edit` first.
- Commit whenever a step works, because others only see what is committed. Put the shape of a public type first and change it as little as you can later.
- Long experiments, dumps and benchmarks stay out of the repository.

**Tests** beside the code are `*_tests.blood`. Those that run JavaScript or compare with the original are `test/*.test.mjs`. Random tests take their numbers from `Chance` in [chance.mts](../tools/bloodjs/test/chance.mts) and play the same seeds each time, so they only fail when something has changed. Once you have changed what one compares or what it makes up, play new ones too: `SEEDS=new pnpm alone google js` does that once, and for a branch that has been pushed, `gh workflow run random.yml --ref BRANCH` plays those of `twins` below on GitHub for 20 minutes, or [others](../.github/workflows/random.yml). What failed stands at the end, and on GitHub on the page of the run, with the command that plays it again, such as `SEED=123 pnpm alone google js`. If that fails on `main` too, it's an old mistake, as GitHub finds them [every night](https://github.com/gt-workshop/gt-page-blood/actions/workflows/random.yml?query=branch%3Amain): say so and carry on.

- `page.Person` is somebody who uses GT Page in a Blood test: `let p = page.open_page(1280.0)`, then `p.press("New document")`, `p.types(..)`, `p.keys(..)`, `p.reads("class")` and `p.sees("class")`. The layers `page.Desk` and `library.Store.Brief([..])` are their computer.
- `build` in [tools/bloodjs/test/build.mjs](../tools/bloodjs/test/build.mjs) makes a small program in JavaScript around the packages that you name, and `native.mjs` beside it asks a native one. They find out themselves what these packages need. Where the tests ask the checked build a lot already, `remembered` there lets native code repeat all its answers at the end, as in [packages/google/test/ours.mjs](google/test/ours.mjs).
- `seedOr(1)` in [tools/bloodjs/test/seeds.mts](../tools/bloodjs/test/seeds.mts) gives a random test its seed, and `seedsOr(1, 200)` one for each of 200 documents. `Chance` beside it makes random numbers of one. If the seed that you choose finds an old mistake, report that and choose another.
- Tests that compare a window of ours with Chrome need a Mac, because other systems have other fonts and keys. `ON_A_MAC` in [scripts/check-blood.mjs](../scripts/check-blood.mjs) names their folders, and `pnpm check:blood js --mac` runs them. They press keys with [packages/typing/test/keys.mjs](typing/test/keys.mjs), because Playwright has other commands for some than a Mac. The test beside it holds `typing` to what Chrome does for each key, on the system that it runs on.
- `twins` in [tools/bloodjs/test/twins.mjs](../tools/bloodjs/test/twins.mjs) proves that the app and the website do the same. You write one program that plays with a seed, step by step, and says after each step what is so. It runs natively and as JavaScript, and where the two say something else, the test shows the step, both lines and the seed. The random lives in `*_tests.blood` are good programs for it, see [packages/github/test/twins.test.mjs](github/test/twins.test.mjs). Say places in a text in the units of JavaScript, `chars.units(text[0..at])`, because natively they are bytes.
- [packages/page/test](page/test) runs the original's React components in Node and compares what they show, and what their buttons do, with ours. `packages/page/editor/test` does that for the toolbar and the keys, with the original's plugins.
- `packages/view/dom/test` plays in a real browser. The original's libraries are installed for `apps/page`, so `createRequire` from there finds them.
- All tests play in the same Chrome, on every computer, because each version draws and edits a little differently. [chrome.mts](../tools/bloodjs/test/chrome.mts) gives it to them, and `pnpm browsers` installs it. To raise it, change `playwright-core` in [apps/web/package.json](../apps/web/package.json), run `pnpm install` and `pnpm browsers`, and play `pnpm check js web` and the comparisons on a branch. GitHub also plays them every night in the next version, which people get in a few weeks: `pnpm browsers chrome-beta` installs that one, and `CHROME=beta` starts it.
- `pnpm compare:app sidebar` plays whole scenes in both versions and compares pictures, elements, focus, storage and more. See [tools/compare](../tools/compare/README.md).

**Lint.** Every piece of advice gets fixed. The one exception is the advice to make a struct copyable when it must not be, because several places change it or because copying it would hide a cost. [blood-lint.json](../blood-lint.json) lists these.

**Blood's `ui`** is used with [a few changes of ours](../tools/ui/README.md), kept as patches.

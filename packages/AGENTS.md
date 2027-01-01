# The Blood code

Read the Blood section of [the root instructions](../AGENTS.md) first. This page says what the packages are, how the app fits together, and what to know about the language, which is newer than most models and search results. The language's own guides are in `~/.blood/default/share/guide/*.md`; look things up with `blood show --docs NAME` and `blood map --sig 'std.Vec.*'` instead of guessing.

## Packages

| Package                                  | Holds                                                                               |
| ---------------------------------------- | ----------------------------------------------------------------------------------- |
| `chars`                                  | Steps through the characters of a text, and tells their kinds                       |
| `json`                                   | Reads JSON into types and writes it from them                                       |
| `texts`                                  | What people read: problems that say what to do next, numbers, dates, order of names |
| `urls`                                   | Web addresses, read as browsers read them                                           |
| `segments`                               | Where the characters, words and sentences of a text begin and end                   |
| `diff`                                   | What changed between two texts                                                      |
| `host`, `host.web`                       | Services of the machine: requests, settings, secrets, files, browser                |
| `doc`                                    | The document: nodes, marks, the schema, changes, selections, history and commands   |
| `markdown`                               | Markdown, GFM, front matter and MDX as a tree with positions                        |
| `highlight`                              | Colors for code                                                                     |
| `script`                                 | A JavaScript parser and a small interpreter for saved rules                         |
| `library`                                | The documents on this machine: saving, versions, folders, links, import and export  |
| `github`, `google`, `chatgpt`, `pangram` | What each connection does, without its screens                                      |
| `grading`                                | Grades the document in the editor with `grader`, and keeps the marks in place       |
| `grader.*`                               | gt-grader                                                                           |
| `view`, `view.dom`                       | A screen as a tree of typed elements, and the browser that shows it                 |
| `icons`                                  | Icons                                                                               |
| `page`                                   | GT Page: its state, its messages and its screens                                    |
| `js`, `npm.*`                            | What only JavaScript needs: bindings, and gt-grader's npm packages                  |

A package that only works in a browser is named after the one it serves, with `.web` at the end, such as `library.web`. Everything else has to compile natively too.

## How the app fits together

**Screens are written once.** `draw` makes a tree of elements from the state, and `on` changes the state for a message. `view.dom` shows the tree in a page and `view.Tree.to_html` writes it as HTML. Class names and styles are the original's, in the same CSS files.

```blood
pub fn draw(s: State, mut v: view.View<Msg>) -> () { .. }
pub fn on(mut s: State, move msg: Msg, mut c: view.Commands<Msg, Job>) -> () { .. }
```

**Nothing waits in `on`.** Work that takes time is a `Job`, a plain value. `perform(move job) -> Msg needs { host.Net, .. }` does it and answers with a message. Timers, focus and scrolling are commands too. So the state changes in one place, and every feature can be tested without a page or a network.

**Features don't know the app.** `google`, `github`, `library` and the others hold types, plain functions that say which services they need, and state machines for what goes on for a while. Only `page` turns them into messages and jobs. Errors are typed (`fails { .. }`). What a person reads about them is a `texts.Problem`, in the feature's `texts.blood` with its other texts.

**Services** are in `host`, or in the feature that is alone in needing one. An app provides the real ones and a test provides made-up ones, such as `host.Net.Told([..])`.

**Time and chance** come from `std.sys.Clock` and `std.sys.Random`, never from JavaScript directly, so that tests can set them.

**The original decides.** `apps/page`, `apps/desktop` and `apps/docs` hold the version in TypeScript. Behavior, texts, limits and timing have to be the same, down to the order of what happens. Port its tests along with the code. Where it uses a library, port what the app needs of that library and compare with the real one on many inputs, including random ones.

## Working here

- `pnpm alone doc` checks, lints and tests one package by itself, natively and as JavaScript, with the last committed version of everything it uses. `pnpm alone doc test` is one step. `pnpm alone doc blood test 'doc.*' -k split` runs any command there, and `pnpm alone doc bloodjs build doc --emit js --fast -o out` builds JavaScript. Run `pnpm check:blood` only for changes that reach many packages.
- Each agent that writes code has a checkout of its own, on its own branch. Run `pnpm install --frozen-lockfile` there first. Stay in your own packages, commit each step that works to your branch, and take what others have finished with `git merge main`. Whoever gave you the task merges your branch.
- Several people can also share one folder. Then commit only your own packages, `git add packages/doc && git commit -m ".." -- packages/doc`, and push with `git push origin main`. Never stash, reset, switch branches or rebase there, and never `git add -A`. If Git says that its index is locked, try again. If the push is refused, run `git pull --no-rebase --no-edit` first.
- Commit whenever a step works, because others only see what is committed. Put the shape of a public type first and change it as little as you can later.
- Tests beside the code are `*_tests.blood`. Tests that run JavaScript or compare with the original are `test/*.test.mjs`; `build` of `tools/bloodjs/test/build.mjs` makes a small program for them. The original's libraries are installed for `apps/page`, so `createRequire` from there finds them. Random tests print their seed.
- Long experiments, dumps and benchmarks stay out of the repository.

## Blood in short

**Files.** `namespace a.b` comes first. There are no imports: write the full path, `chars.is_digit(c)`. A name is unique in its namespace across all files, `priv` ones and tests included. Comments are `//` and `///`. There are no semicolons, and a function's body needs braces.

**Functions.** `pub fn f(x: T, mut y: U, move z: V) -> R needs { S } fails { E }`. A parameter is borrowed unless it says `mut` or `move`, and the call says so again: `f(x, mut y, move z)`. A receiver gets its `mut` by itself. `f: |u32| -> bool` takes a closure, `{ c => c == 'a' }`, which may not leave the call. Only a closure that captures nothing can be kept, as an `fn(T) -> R`.

**Values.** `let` can be assigned again. `const` needs its type. Integers stop the program when they overflow, so compare before subtracting, or use `i64`. There is no `as`: `x.to_u64()`. An untyped `[1, 2]` is an array of fixed size; annotate `Vec<u32>` to grow it. `Row { n: 6, ..old }` copies the rest.

**Text.** `str` is UTF-8 with `.len()`, `.byte(i)` and `s[a..b]`, which borrows; `.clone()` keeps it. Write `"$name ${a.b}"`, `$$` for a dollar sign and `r#".."#` for raw text. Append with `s.push(text)`; there is no `+`. Characters are `'A'`, of type `u32`.

**Lists and maps.** `Vec` has no `last()` and no `enumerate()`; loop over `0..xs.len()`. `try_pop`, `try_remove`, `find_index` and `get_cloned` give an `Option`, while `pop`, `remove` and `set` can fail. `Map.lookup(k) ?? x` is the quick way to read, and `modify(k) { v => .. }` changes in place. Comprehensions: `[f(x) for x in xs if p(x)]`. `for x in move xs` owns what it gets, and `for x in mut xs` changes it.

**Choices.** `match` covers every case. `if x is .Some(v) && v > 2 { .. }` binds, and `let .Some(v) = x else { return }` leaves early. `a ?? b` gives a default for a missing value and for a failure. `for .. { if p { break v } } else { w }` is an expression.

**Failures.** `fail .Late`, `f()?` passes one on, `try { f()? } catch { Bad { .. } => x }` handles it, and `try f()` makes a `Result`. Name the failures you catch; a catch-all counts as advice.

**Services.** `pub service Net { fn send(..) -> .. }`, `pub layer Fetch: host.Net { .. }` and `provide { host.web.Fetch } { .. }`. Whoever calls one says `needs { host.Net }`. A layer can't be provided inside a closure, so put it in a function.

**Ownership.** Nothing is shared: a tree with shared parts is a list of nodes and ids into it. A borrowed slice can't outlive what it came from; when the compiler says `view_escapes`, clone it into a `let` first. A closure can't move what it captured.

**Types.** `@derive(Copy, Eq, Show)`; `Clone` comes by itself. There are no type aliases. A trait can have type parameters and default bodies. `type`, `namespace` and other keywords can name a field as `r#type`. Methods can only be added in the package of the type. Companions are `Event.Kind`.

**Visibility.** `priv` functions and structs can be used from every file of the package, and `priv` methods only from their own file. Mark what other packages use `pub`.

**Manifests.** `Package { name: "doc.web", src: ".", caps: [], deps: [Dep { name: "doc" }] }`. A package that waits or provides a layer that does needs `caps: [.Scheduler]`, also on its `js` dependency. First-party packages such as `yaml` or `http` are `Dep { name: "yaml", source: .Blood }`; try `blood pkg search` before writing your own.

**Traps.** No trailing closure in the head of an `if`, `while` or `for`: put it in a `let` first. `while true` has no value, `loop` does. `"$x"` of an enum is its full name, such as `Tag.Div`. `chars.at(text, i + 1)` stops the program natively when `i` is a wide character, so add `chars.width(c)`. Blood has no formatter: keep lines below about 120 characters and look at the files around yours.

## JavaScript

[Our compiler](../tools/bloodjs/README.md) prints one module for each namespace. Only its fast builds ship.

- A struct is a plain object with names in camel case, an enum variant without values is its name as text, and one with values is `{ $: "Local", .. }`. An `Option` is the value or `undefined`, so it can't hold `null`.
- Text offsets count UTF-16 units there and bytes natively. Never add a number you know for only one of them. Convert at the edge where a server or a file expects one of the two.
- JavaScript belongs in a binding: a function whose whole body is `js.expr("..", pure: true)`. General ones are in `packages/js`, others in your `.web` package. `wait: true` waits for a promise and needs `std.tasks.Tasks`.
- `js.later { => markdown.parse(text) }` loads what the block uses when it runs, so that a page starts with less code. Put everything in one that the first screen can do without, such as dialogs, connections and exports. Natively the block just runs.
- `js.Worker` runs work that takes long beside a page. The worker's code is an ordinary function: `pub fn serve(page: js.Port<Job, Answer>) needs { std.tasks.Tasks } { let session = Session.new(); while true { page.post(session.answer(page.next())) } }`. The page calls `let worker = js.Worker.start(grading.web.serve)?` once and keeps it, then `worker.ask(job)?` for each job. Where a job has several answers or none, use `post` and `listen`. Put a limit on work that can hang, `with_timeout(std.time.seconds(2)) { worker.ask(job)? }`, then `worker.end()` and start another. A `js.Error` says that the worker is gone or never came: `js.Worker.here` runs the same function in the page. Messages are plain values: no functions, maps or sets.
- A `/// js: CODE` line gives a function other code in fast builds. Keep those few: the Blood body stays the definition, and tests cover both.
- For speed, look at what was printed. Don't `.clone()` structs or lists that also change, because their type then checks for sharing at every change. Read maps with `lookup` or `get_view`, and lists with `try_pop`, since `m.get(k) ?? x` catches an exception. A `mut` parameter that is a number or a `Copy` struct becomes an object. Use `u32` for bit masks.
- A loop that runs on every keystroke shouldn't make objects or cut texts for each character.
- If the compiler itself is wrong, copy `tools/bloodjs` to a folder of your own and fix it there: `COPY/bloodjs --test` runs its tests and `COPY/bloodjs --path` prints the built compiler. Then copy the changed files back at once, with a test in `tools/bloodjs/test`, and commit them.

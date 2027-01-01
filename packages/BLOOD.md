# Blood in short

What to know about Blood 0.0.28 to write code here. The language's own guides are in `~/.blood/default/share/guide/*.md`. Look things up with `blood show --docs NAME` and `blood map --sig 'std.Vec.*'` instead of guessing. The program is in `~/.blood/bin`.

## The language

**Files.** `namespace a.b` comes first. There are no imports: write the full path, `chars.is_digit(c)`. A name is unique in its namespace across all files, `priv` ones and tests included. Comments are `//` and `///`; there is no `/* */`. There are no semicolons, and a function's body needs braces.

**Functions.** `pub fn f(x: T, mut y: U, move z: V) -> R needs { S } fails { E }`. A parameter is borrowed unless it says `mut` or `move`, and the call says so again: `f(x, mut y, move z)`. A receiver gets its `mut` by itself. A parameter that goes into a struct, or that a callback of JavaScript reads later, has to be `move`, unless it is a plain value.

**Closures.** `f: |u32| -> bool` takes one, `{ c => c == 'a' }`, which may not leave the call. Only a closure that captures nothing can be kept, as an `fn(T) -> R`, and functions can't be put in a list. A closure can't move what it captured, so take `msg: page.Msg` and use `msg.clone()` inside. Function types can't say `needs`. In a closure for a generic function, `.None` and `.Some(x)` need a type on the `let`: `let found: Option<u32> = look { .. }`.

**Values.** `let` can be assigned again. `const` needs its type. Integers stop the program when they overflow, so compare before subtracting, or use `i64`. There is no `as`: `x.to_u64()`. An untyped `[1, 2]` is an array of fixed size; annotate `Vec<u32>` to grow it. `Row { n: 6, ..old }` copies the rest. A struct with `priv` fields can't be made with `.{}` outside of its package.

**Changing what is inside.** A value inside an `Option` or another enum can't be changed in place. Take it out and put it back: `let was = std.mem.take(mut s.open)`, `let .Some(o) = move was else { return }`, change `o`, then `s.open = .Some(move o)`.

**Text.** `str` is UTF-8 with `.len()`, `.byte(i)` and `s[a..b]`, which borrows; `.clone()` keeps it. Write `"$name ${a.b}"`, `$$` for a dollar sign and `r#".."#` for raw text. Append with `s.push(text)`; there is no `+`. Characters are `'A'`, of type `u32`. An `f64` is written with a fraction, `224.0`, so use `.to_u64()` for whole numbers in CSS and ARIA.

**Lists and maps.** `Vec` has no `last()` and no `enumerate()`; loop over `0..xs.len()`. `try_pop`, `try_remove`, `find_index` and `get_cloned` give an `Option`, while `pop`, `remove` and `set` can fail. Append lists with `append_copy`, `append_cloned` or `append_move(move w)`. `Map.lookup(k) ?? x` is the quick way to read, and `modify(k) { v => .. }` changes in place. Comprehensions: `[f(x) for x in xs if p(x)]`. `for x in move xs` owns what it gets, and `for x in mut xs` changes it.

**Choices.** `match` covers every case. `if x is .Some(v) && v > 2 { .. }` binds, and `let .Some(v) = x else { return }` leaves early. `a ?? b` gives a default for a missing value and for a failure. `for .. { if p { break v } } else { w }` is an expression. `x?` only leaves a function that gives the same enum.

**Failures.** `fail .Late`, `f()?` passes one on, `try { f()? } catch { Bad { .. } => x }` handles it, and `try f()` makes a `Result`. Name the failures you catch; a catch-all counts as advice.

**Services.** `pub service Net { fn send(..) -> .. }`, `pub layer Fetch: host.Net { .. }` and `provide { host.web.Fetch } { .. }`. Whoever calls one says `needs { host.Net }`. A layer can't be provided inside a closure, so put it in a function. Layers for the machine, such as the clock, belong in `main` or a test. One `provide` around the whole program serves all that it does later. A `pub layer Desk = { A, B }` is several at once, and `needs { Desk }` asks for them.

**Waiting.** Whoever waits says `needs { std.tasks.Tasks }`. `scope`, `fork`, `all`, `race` and `with_timeout` do several things at once. A closure can't be lent inside a `race`, so race in a function with a name.

**Ownership.** Nothing is shared: a tree with shared parts is a list of nodes and ids into it. A borrowed slice can't outlive what it came from; when the compiler says `view_escapes`, clone it into a `let` first. What a `fn(str) -> T` gives counts as borrowed from its argument, so write `fn(move str) -> T` for one that is kept.

**Types.** `@derive(Copy, Eq, Show)`; `Clone` comes by itself. A struct that can be copied has at most 64 bytes, and lint wants `Copy` on every struct of plain values. `@derive(std.Enum)` on an enum without values saves a list of names: `std.Name.name(t)` is `code_block` for `.CodeBlock`, `std.FromName.from_name(text)` reads that, and `std.Variants.values<Type>()` has all of them. There are no type aliases. An enum that contains itself goes through `std.Box<T>`. A trait can have type parameters and default bodies. `type`, `test`, `is`, `fork` and other keywords can name a field as `r#type`. Methods can only be added in the package of the type. Companions are `Event.Kind`. A generic function that keeps messages or jobs asks for `Msg: std.Storable`.

**Visibility.** `priv` functions, structs and constants can be used from every file of their namespace, and `priv` methods only from their own file. Mark what other namespaces use `pub`, also those of the same package.

**Manifests.** `Package { name: "doc.web", src: ".", caps: [], deps: [Dep { name: "doc" }] }`. A package that waits or provides a layer that does needs `caps: [.Scheduler]`, also on its `js` dependency, and `test_caps` are for its tests alone. First-party packages such as `http` are `Dep { name: "http", source: .Blood }`; try `blood pkg search` before writing your own. A new one goes into `package.lock`, where the entries are sorted by name.

**Traps.**

- No closure with braces in the head of an `if`, `while` or `for`: put its value in a `let` first, or write `any({ .. })`.
- `while true` has no value, `loop` does.
- `"$x"` of an enum is its full name, such as `Tag.Div`.
- A path is looked up in its own namespace first. In `page`, `google.Job` is `page.google.Job`, because there is one. `page.shell` has no `google` of its own, so there it is the package's.
- A text `const` can't be a pattern in a `match`. Compare with `==`.
- One arm of a `match move x` that looks deeper, such as `.RunAs { job: .Link(.Read { .. }), .. }`, makes what all other arms bind borrowed. Bind the whole there, `.RunAs { job, .. } => if job is .Link(..) { .. }`.
- A group of layers can't hold one that takes arguments: name that one beside the group in each `provide`.
- `chars.at(text, i + 1)` stops the program natively when `i` is a wide character, so add `chars.width(c)`.
- `std.text.find` fails, and `text.find(..)` gives an `Option`.
- A default for a field can't be a tuple, a tuple can't be assigned to, and long tuples can't be compared.
- `blood check` and the tests accept some code that only a build refuses, with `[lower] unsupported ownership`. So after work on a native package also build the program: `pnpm alone NAMES,app.native blood build app.native.main -o FILE`.
- `blood test` runs at most 500 tests, unless it gets `--all-reaching`.
- Blood has no formatter: keep lines below about 120 characters and look at the files around yours.

## JavaScript

[Our compiler](../tools/bloodjs/README.md) prints one module for each namespace. Only its fast builds ship.

- A struct is a plain object with names in camel case, an enum variant without values is its name as text, and one with values is `{ $: "Local", .. }`. An `Option` is the value or `undefined`, so it can't hold `null`. A `Map` is JavaScript's own, unless the program walks over maps of its type and also calls `.remove` on one. Use `.shift_remove`, which keeps the order.
- Code that ships has short names for the structs and enums that no other JavaScript looks into, which makes a page a tenth smaller. A binding opens the types it takes and gives, with all that is in them. One that only passes values on, such as `js.expr("#0.add(#1)", opaque: true)`, says so.
- Text offsets count UTF-16 units there and bytes natively. Never add a number you know for only one of them. Convert at the edge where a server or a file expects one of the two. Nor does a distance in one text mean anything in another: a cursor that goes back to its place after the text around it was replaced goes as many units in, with `to_units` and `from_units` of `doc.Pool`. Otherwise it lands inside a character natively, and the app stops. `chars.units_after` and `doc.Pool.units_after` go so many units on.
- JavaScript belongs in a binding: a function whose whole body is `js.expr("..", pure: true)`. General ones are in `packages/js`, others in your `.web` package. `wait: true` waits for a promise and needs `std.tasks.Tasks`. An operation of a layer can't contain one, so it calls a function that does.
- A struct that can't be copied changes in place. One with `@derive(Copy)` is made again for each change. So what several callbacks change through `js.Ref.use` must not be `Copy`: the compiler refuses that, and `blood-lint.json` lists these structs.
- `js.later { => markdown.parse(text) }` loads what the block uses when it runs, so that a page starts with less code. Put what few people need into one, such as an export. `js.try_later` tells when the code can't be loaded. Natively the block just runs. `page.editor.mdx` shows how a part of the screen arrives that way. What everybody needs soon after the first screen comes in one piece instead: [the guide](AGENTS.md#how-the-app-fits-together) says what belongs to `page.rest`.
- `js.Worker` runs work that takes long beside a page. The worker's code is an ordinary function: `pub fn serve(page: js.Port<Job, Answer>) needs { std.tasks.Tasks } { let session = Session.new(); while true { page.post(session.answer(page.next())) } }`. The page calls `let worker = js.Worker.start(grading.web.serve)?` once and keeps it, then `worker.ask(job)?` for each job. Where a job has several answers or none, use `post` and `listen`. Put a limit on work that can hang, `with_timeout(std.time.seconds(2)) { worker.ask(job)? }`, then `worker.end()` and start another. A `js.Error` says that the worker is gone or never came: `js.Worker.here` runs the same function in the page. Messages are plain values: no functions, maps or sets.
- A `/// js: CODE` line gives a function other code in fast builds. Keep those few: the Blood body stays the definition, and tests cover both. [notes.test.mjs](../tools/bloodjs/test/notes.test.mjs) finds all of these functions that take and give plain values, and compares what they say natively and in JavaScript. When one is only meant for some texts or numbers, write that down there. Don't use `codePointAt` there, which V8 gets wrong now and then in code that has run often: `chars.at` is right. `/// js: lower` and the like say how the variants of an enum are spelled, and go on the enum.
- For speed, look at what was printed. Don't `.clone()` structs or lists that also change, because their type then checks for sharing at every change. `m.get(k) ?? x`, `text.find(word) ?? 0` and `list.pop() ?? x` cost nothing, but a function of ours that fails throws an exception, so let one that often finds nothing give an `Option`. Lending a variable as `mut` costs next to nothing, while a field that is a number, a text or a `Copy` struct is lent in a small object of its own. Use `u32` for bit masks.
- A loop that runs on every keystroke shouldn't make objects or cut texts for each character.
- An `i64` is exact there, also for nanoseconds, but each operation on one is a call. Use `i32` in loops that run often, `texts.now()` for the date and `host.now_ms()` for how long something takes. A `u64` has to stay below 2^53.
- If the compiler itself is wrong, copy `tools/bloodjs` to a folder of your own and fix it there: `COPY/bloodjs --test` runs its tests and `COPY/bloodjs --path` prints the built compiler. Then copy the changed files back at once, with a test in `tools/bloodjs/test`, and commit them.

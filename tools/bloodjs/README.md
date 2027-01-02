# bloodjs

Our Blood to JavaScript compiler. Official Blood has no JavaScript output, so gt-grader's npm packages and the web version of GT Page are built with this one.

```sh
tools/bloodjs/bloodjs build npm --emit js --fast -o npm/build   # the first run builds the compiler
tools/bloodjs/bloodjs --test                                    # the backend's own tests
tools/bloodjs/bloodjs --test later docs                         # those in later_tests.blood and docs_tests.blood
node --test 'tools/bloodjs/test/*.test.mjs'                     # programs built both ways and run
```

You build a function, or a namespace with all that is `pub` in it and below it. A package with a name below it is only a part of that when it is one of its dependencies: `build npm` has `npm.core` in it, and `build doc` doesn't have `doc.native`.

It is the official compiler at a pinned commit with one more backend laid over it:

- `js/` is the backend, the namespace `blood.js`. It lowers checked Blood to JavaScript syntax trees, tidies them (`tidy.blood`, `shorten.blood`) and prints one ES module per namespace with its declarations (`types.blood`). `runtime.blood` and `fast.blood` hold the small runtime it writes beside them. A new function there needs a line in `acts.blood`, which says whether a call may go when nobody uses its value.
- `driver/` is the `blood build --emit js` command.
- `upstream.patch` changes the few official files that need to know about the command. It also cuts off what ours leaves to `blood` itself, such as programs for a computer and tests: the calls that led there come to `driver/only.blood`. Without LLVM and the linker, ours is built in half the time and with two thirds of the memory, so Vercel's smallest machine can do it.
- `bloodjs` fetches the commit, adds all of this and caches the build by the hash of its sources. Edit a file and run it again to rebuild: it builds in one checkout that stays and with a store of its own, so only what changed is compiled. The first build takes four minutes and 6 GB on a machine with four processors, and a minute and a half and 9 GB on a Mac with sixteen. One after a change takes less, depending on how many files use what changed. Several can start at once: one builds and the others wait for it.
- `kept.mjs` runs each build of a program, or copies what an equal one has made before. At most four run at a time on a computer, fewer with less than 16 GB of memory. On a new computer, it has Blood fetch its packages first (`fetch.mjs`).

What was checked of a workspace is kept in `~/.cache/gt-page/checked`, for all compilers with the same commit and the same `upstream.patch`. After a change to these two, the next build of each workspace checks everything again, which takes about a minute and 3 GB. A change to `js/` costs nothing like that. Blood's own store holds 10 GB for the whole computer, which large native builds fill within minutes, so neither this nor the compiler is in it. Every ten minutes at most, a build lets go of what was checked in folders that are gone, and of the oldest beyond 20 GB.

## Checked and fast builds

A plain `--emit js` build behaves like native Blood: arithmetic that overflows and indexes out of range stop the program, and text offsets count UTF-8 bytes. Use it for tests.

`--fast` is for code that ships. It prints JavaScript's own operators and unchecked indexes, and text offsets count UTF-16 units, as JavaScript's own do. Code for both builds steps through text with the `chars` package instead of assuming the width of a character.

A `u64` has to stay below 2^53 there, as lengths and counts do. An `i64` is exact in both builds, which times in nanoseconds need, but each operation on one is a call. In a loop that runs often, use `i32`.

A failure has no stack in a fast build. Programs expect it, and V8 would take a microsecond to write the stack down. A checked build shows where it began.

## Values in JavaScript

| Blood                 | JavaScript                                                                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| a struct              | An object, with names in camel case.                                                                                                             |
| a variant of an enum  | Its name as text. One that holds something is `{ $: "Local", .. }`.                                                                              |
| `Option`              | The value or `undefined`.                                                                                                                        |
| `Result`              | `{ $: "Ok", value }` or `{ $: "Err", error }`.                                                                                                   |
| a failure             | An exception, unless what calls it says right there what to do when nothing was found.                                                           |
| `std.Ordering`        | -1, 0 or 1, as JavaScript's `sort` wants it.                                                                                                     |
| `Vec`, arrays, tuples | An array.                                                                                                                                        |
| `Map`, `Set`          | JavaScript's own. See below.                                                                                                                     |
| `i64`, `u64`          | A number. One past 2^53 is a BigInt.                                                                                                             |
| a `mut` borrow        | The struct, list or map itself. What JavaScript copies, such as a number, a text or a `Copy` struct, is lent in an object with the value in `v`. |

Looking something up costs no exception: `m.get(key) ?? 0` prints just that, and so do `text.find(word) ?? 0`, `list.pop() ?? { return }` and a `catch` of `std.NotFound` around one such call. Your own functions that can fail do throw, so let one that often finds nothing give an `Option`.

Code that ships has shorter names where nobody can tell. A struct or an enum that no other JavaScript looks into gets a letter for each field and a number for each variant. Others look into what the entry takes and gives and into what a binding hands on, and into all that is in these. To keep that little, build the function that a page starts with, `page.main`, and not the whole namespace `page`, whose exports are for everyone. The compiler doesn't see code that imports the module of another package from the same folder. To make or read a struct of that package, build it by itself too and import that. A binding as plain as `#0`, `#1(#0)` or `#0.name = #1` only passes on what it gets, and the compiler sees that. Any other that does the same says so, and then its types stay short: `js.expr("#0.add(#1)", opaque: true)`.

`Map.remove` moves the last entry into the gap, which JavaScript's `Map` can't do. So when a program walks over maps of one type and calls `.remove` on one, all maps of that type get a table of Blood's, which is larger and slower. `.shift_remove` keeps the order of the others, and the map stays JavaScript's own.

## Code that loads later

`js.later` loads the code that a block uses, then runs the block:

```blood
pub fn open(text: str) -> Doc needs { std.tasks.Tasks } { js.later { => markdown.parse(text) } }
```

This prints `(await import("./markdown.js")).parse(text)`, and a bundler puts that code in a file of its own. `js.try_later` also fails with a `js.Error` when the code can't be loaded. Natively, where all code is there, both just run the block.

The program is split by definition, not by namespace. Where a page uses `markdown.title` at once and the rest later, `markdown.js` holds `title` and `markdown-later.js` the rest. Everything `pub` in the namespace you build is an export and stays in its module, so build the function that a page starts with: `bloodjs build page.main`. The build prints a `note:` for a block that has nothing to load and says what uses its code at once.

## Workers

`js.Worker` runs a function in a thread of its own, so that a page never waits for it. The two share nothing: each message is copied.

```blood
// The worker's side, in `page.colors`. What it keeps from one message to the next is in its variables.
pub fn serve(page: js.Port<Job, Colors>) needs { std.tasks.Tasks } {
    let known = Known.new()
    while true { page.post(known.colors(page.next())) }
}

// The page's side.
let worker = js.Worker.start(page.colors.serve)?
let colors = worker.ask(job)?
```

`start` takes the name of a function and prints `new Worker(new URL("./page.colors.serve.worker.js", import.meta.url), { type: "module" })`. The build writes that file beside the module, and it loads only what the function needs. A page loads none of that, as long as you build what the page starts with.

Vite finds such a worker by itself. Give it `worker: { format: 'es' }` when the worker loads code later. esbuild and rolldown leave the address as it is, so give them the `.worker.js` files as entries too and keep both in one folder.

## Types

Each module comes with a `.d.ts` file that says all the Blood code knows: names in camel case, `///` docs as JSDoc, which fields may be missing, which lists are only read, what a function throws, and the exact value of a constant made of texts and numbers.

`tsc` checks code against these files, so a JavaScript package needs no handwritten types for what Blood can say.

## Lines for JavaScript

A few lines in a `///` comment speak to this compiler. The declarations leave them out.

| Line                                            | On                           | Says                                                                                                                                                                                           |
| ----------------------------------------------- | ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `js: Math.hypot(#0, #1)`                        | a function                   | The JavaScript that stands for a call in a fast build. `#0` is the first argument. Start the code with `!` when it does more than compute a value, and put a negation in parentheses: `(!#0)`. |
| `js: options`                                   | a struct                     | A caller builds it one field at a time, so its fields aren't `readonly` but the lists in them are.                                                                                             |
| `js: readonly`                                  | a struct or an enum          | Callers only read it.                                                                                                                                                                          |
| `js: camel`, `kebab`, `snake`, `lower`, `upper` | an enum                      | How its variants are spelled.                                                                                                                                                                  |
| `js: untagged`                                  | an enum                      | A value is what its variant holds, with no tag.                                                                                                                                                |
| `js: undefined`, `js: null`                     | a variant                    | What this variant of an untagged enum is.                                                                                                                                                      |
| `js: numbers`                                   | an enum                      | Its variants are 0, 1, 2 and so on. One that holds something is an object with its number in `$`.                                                                                              |
| `ts: Set<#0>`                                   | a type                       | The TypeScript type it stands for. `#0` is its first type argument.                                                                                                                            |
| `ts: 10`                                        | a field                      | The type of this field.                                                                                                                                                                        |
| `args: text, listener(event)`                   | a field, a variant or a type | Names for the parameters of the function it holds.                                                                                                                                             |

```blood
/// Where `part` comes next in `text`, or `NONE`.
/// js: #0.indexOf(#1, #2)
pub fn find(text: str, part: str, from: u64) -> i64 { .. }
```

The Blood body stays the definition: native and checked builds run it, and tests should cover both. An argument runs once and in its turn, however often the code names it.

Never write `codePointAt` in such a line. V8 gives a wrong number for it now and then, in code that has run often, and which code that is depends on everything around it. Use `chars.at`.

A `match` or a row of `if` that compares one value with four or more whole numbers prints as a `switch`, in every build. Together with `js: numbers`, that is the fastest way to choose between many things, as an interpreter does for every step.

`s.lower()` and `s.upper()` print as `toLowerCase()` and `toUpperCase()`, which turn a few characters such as `ß` and `İ` into two where Blood's own don't. `chars.lower` is the same in every build.

## After an update of Blood

`blood`, its `ui` and this compiler belong to one version, so they are raised together:

1. **Blood.** Its repository says in `releases` what each version needs. Take one after the other, and not two at once. `node --test scripts/versions.test.mjs` names the places that still have the old number. [The action that installs Blood](../../.github/actions/blood/action.yml) also has the commit of a version and, for Windows, a checksum.
2. **`ui`.** [The guide to our changes](../ui/README.md#after-an-update-of-blood) says how to renew a patch that doesn't fit any more.
3. **This compiler.** Write the commit of the release into `bloodjs`. In a checkout of that commit, run `git apply --reject` with `upstream.patch`, mend what doesn't fit, and write the patch anew with `git diff`. The names in `stages` in `bloodjs` have to be those of `compiler/emit/stage_cone.blood`. Then copy `js` to `compiler/js` and `driver` to `compiler/drive/js` in the checkout, and let Blood check them until it has nothing to say. That takes half a minute each time:

   ```sh
   blood check blood.js.build_as blood.js.write_files blood.js.find_unfit blood.drive.dispatch_js_v2 --all-errors
   ```

4. **The tests.** First those of this folder, as above. Then `pnpm check`, `pnpm compare:grader`, and [the scenes](../compare/README.md) on the website and in the window.

A trial with 0.0.30 needed a few lines in `upstream.patch` and nothing in `js`. It passed Blood's check, but nobody has built it or run a test with it.

## Origin

The backend started as the `js-backend` branch of [jfrolich/blood](https://github.com/jfrolich/blood/tree/js-backend) at `78560bc`, a fork of [anomalyco/blood](https://github.com/anomalyco/blood). Both are under the MIT license in [LICENSE](LICENSE). We added the fast build and its runtime, the shorter output and the lines above.

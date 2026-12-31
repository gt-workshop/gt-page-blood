# bloodjs

Our Blood to JavaScript compiler. Official Blood has no JavaScript output, so gt-grader's npm packages and the web version of GT Page are built with this one.

```sh
tools/bloodjs/bloodjs build grader.npm --emit js --fast -o dist   # the first run builds the compiler
tools/bloodjs/bloodjs --test                                      # the backend's own tests
node --test tools/bloodjs/test/fast.test.mjs                      # programs built both ways and run
```

It is the official compiler at a pinned commit with one more backend laid over it:

- `js/` is the backend, the namespace `blood.js`. It lowers checked Blood to JavaScript syntax trees, tidies them and prints one ES module per namespace. `runtime.blood` and `fast.blood` hold the small runtime it writes beside them.
- `driver/` is the `blood build --emit js` command.
- `upstream.patch` changes the few official files that need to know about the command.
- `bloodjs` fetches the commit, adds all of this and caches the build by the hash of its sources. Edit a file and run it again to rebuild.

## Checked and fast builds

A plain `--emit js` build behaves like native Blood: arithmetic that overflows and indexes out of range stop the program, and text offsets count UTF-8 bytes. Use it for tests.

`--fast` is for code that ships. It prints JavaScript's own operators and unchecked indexes, and text offsets count UTF-16 units, as JavaScript's own do. Code for both builds steps through text with the `chars` package instead of assuming the width of a character.

A function can name the JavaScript that stands for a call to it in a fast build:

```blood
/// The character at `i`, or `END` past the last one.
/// js: (#0.codePointAt(#1) ?? 1114112)
pub fn char_at(text: str, i: u64) -> u32 { .. }
```

`#0` is the first argument. The code should only compute a value from its arguments. Start it with `!` when it does more, as in `/// js: !#0.focus()`. The Blood body stays the definition: native and checked builds run it, and tests should cover both.

`s.lower()` and `s.upper()` print as `toLowerCase()` and `toUpperCase()`, which turn a few characters such as `ß` and `İ` into two where Blood's own don't. `chars.lower` is the same in every build.

## Origin

The backend started as the `js-backend` branch of [jfrolich/blood](https://github.com/jfrolich/blood/tree/js-backend) at `78560bc`, a fork of [anomalyco/blood](https://github.com/anomalyco/blood). Both are under the MIT license in [LICENSE](LICENSE). We added the fast build, its runtime and the `js:` line.

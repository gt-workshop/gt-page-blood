# Our changes to `ui`

GT Page's window is drawn with `ui`, Blood's own library for windows. Some things in it have to be different for us:

- `colors.patch`, `colors-linux.patch` for Linux and `colors-windows.patch` for Windows: colors mix as browsers mix them, as sRGB numbers and not as light. Letters keep the coverage that the system gives them, and nothing is dithered. Without it everything translucent is too light or too dark, as are thin letters.
- `fonts.patch`, `fonts-linux.patch` for Linux and `fonts-windows.patch` for Windows: a font's path can ask for a weight and for letter spacing in ems, as in `window.font(slot, "/fonts/Text.ttf#wght=550,track=-0.03", 0)`. Blood's `ui` only knows the weights that a font has names for, and letter spacing only on Android. On Linux and Windows it also gives letters the widths and the places that they have in Chrome there, turns features of a font on and off, and takes `index` (the number of a font in its file), `bold` and `slant` (made from letters that aren't).
  On Windows the letters themselves come from `packages/lines/native/windows/drawn.c`, so that they look as in Chrome and are measured by the same code that lays the text out. A program without `lines.native` keeps the letters of Blood's `ui`.
- `edges.patch` (Mac; `fonts-linux.patch` does it too): letters may reach out of the box of their text at both sides. Blood's `ui` cuts them off there, and a slanted "j" at the start of a text loses its tail.
- `emoji.patch` (Mac): emoji have the size and the place that Chrome gives them. Blood's `ui` enlarges those for half the size. CoreText has other ones for sizes below 24 points, and moves those by half of the space that it puts between them.
- `large.patch` (Mac): letters stand on the nearest quarter of a pixel until they are 162 pixels large, as in Chrome. Blood's `ui` puts those of more than 128 on whole pixels.
- `gaps.patch` (Mac): a font can ask for lines that overlap, as the system's fonts for Tamil and Burmese do. Blood's `ui` then forgets everything that the font says about its heights, and its letters stand too high.
- `slant.patch` (Mac): letters are made slanted or bold when their font has none that are, as browsers do it. A font asks for that as on Linux and Windows, behind its path or its name, where it can ask for letter spacing too: `window.font(slot, "PingFangSC-Regular#bold,slant,track=0.01", 0)`. Blood's `ui` leaves them as they are.
- `small.patch` (Mac): letters of our own fonts can be smaller than 6 points, as in a document with text of 1 point. Blood's `ui` draws them as if they had 6.
- `pictures-linux.patch` (Linux): letters that are pictures in their font, as emoji mostly are there. They have an atlas with colors, and the sizes, places and smoothness that Chrome gives them. Blood's `ui` leaves them out on Linux.
- `pictures-windows.patch` (Windows): letters that have colors in their font. `packages/lines/native/windows/colored.c` paints them, they go into the atlas that letters with colored edges have, and the window draws them as it draws pictures. Blood's `ui` shows them in the color of the text.
- `access.patch` (Mac): the view that shows a window lets somebody else answer what screen readers ask, which is `packages/access/native`. Blood's `ui` has answers of its own, but it knows about a dozen kinds of things, and no links, boxes to tick, menus, tables or texts with lines.
- `clipboard-linux.patch` (Linux): a window on Wayland lets somebody else hear when its connection begins, when something may have come in, when the left button goes down and up, and when it ends, which is `packages/host/native/linux/clip_wayland.c`. Only a window with the focus hears of the clipboard there, and only the button that is down can drag something to another program. Blood's `ui` has a clipboard of its own, but only for plain text, and nothing to drag with. It isn't asked for here: two in one program end each other's drags.
- `drops.patch` (Mac): the view that shows a window lets somebody else hear of what is dragged over it, which is `packages/drops/native`. Blood's `ui` takes nothing from other programs.
- `films-linux.patch` (Linux): the pictures of a film get into the window, as on the other systems. What draws the window there has places for pictures that a program makes itself, but Blood's `ui` refuses to fill them.
- `gnome.patch` (Linux): on a desktop that gives the windows of Wayland no frame, as GNOME does, or no other pointers than the arrow, the window is one of X11. Otherwise it would have no title there, and nothing to move it or to close it with. `wayland-title.patch` gives it these where a window of X11 is soft.
- `hands.patch` (all systems): the pointer can be a hand, open over what somebody can take and move, and closed while they do. Blood's `ui` has neither. Windows doesn't either, so it stays the arrow there. On a Mac there can also be no pointer at all, as over a film that runs.
- `held-keys.patch` (Mac): somebody who holds a key and picks an accented letter gets that one in the place of the first. Blood's `ui` doesn't tell the system which letter stands before the cursor, and doesn't pass on that one goes, so that both are there afterwards. `held-keys.m` tries it in a window that nobody sees.
- `menu-bar.patch` (Windows): the system's menu bar is seen in a window. Blood's `ui` opens its windows without a surface for what the system itself draws into the frame, and the bar stays empty. The Alt key alone leads to the bar, as everywhere on Windows, which `ui` prevents because its own windows have none.
- `menu-key.patch` (all systems): the key that opens menus, as most keyboards for Windows and Linux have it. Blood's `ui` doesn't tell about it.
- `mouse.patch` (Mac): a window in the background is as quiet as one of a browser. The first click only brings it to the front, and nothing lights up below the pointer there. The pointer is hidden while somebody writes, until they move it. A press says how many clicks came one after the other, because people can choose their own speed for that. `mouse.m` tries it in a window that nobody sees.
- `moves.patch` (Mac): a window hears of the mouse right after full screen. Until the pointer has left the window once, the system says of no move then in which window it is. Blood's `ui` passes over such moves, so that nothing lights up below the pointer, which stays an arrow over text. `mouse.m` tries it too.
- `narrow.patch` (all systems): a text is seen through an opening of one pixel too, as in the strips of something that gets fainter towards one side. Blood's `ui` leaves a text out where no more than half a point of it is seen, which is a whole pixel on most screens of today.
- `older-linux.patch` (Linux): the window can also be built for systems with a Wayland before 1.20, such as Ubuntu 20.04 and Debian 11, which the app is linked with. The generated code in `ui` calls a function that came with that version. It also asks the driver of the graphics card for no more than that has, as the ones from that time refuse otherwise. One that is too old for the window's shaders counts as none. Blood's `ui` shows a black window with it.
- `own-keys.patch` (Mac): people can give keys commands of their own, in `~/Library/KeyBindings/DefaultKeyBinding.dict`. With such a file, a key comes with the names of the commands that AppKit has for it, which `typing.own_of` reads. Blood's `ui` drops these. `own-keys.m` tries it.
- `paced.patch` (Windows): after each picture the system says once that the display can take the next one, with `EV_TICK`, and not before. So the window makes one picture at a time and hears every key meanwhile. Blood's `ui` stands still until the display has shown the last picture, which takes up to four times 16 ms for a letter when a check is ready at the same time.
- `redraw.patch` (Linux and Windows): on a computer without a graphics card the processor draws the window, and only the parts of it that have changed. Blood's `ui` draws everything for each letter that somebody types, which takes a quarter of a second there. `gt_page_changes.h` finds these parts.
- `scaled.patch` (all systems): letters in something that is larger or smaller for a moment, such as a menu that opens, are the ones that it has at rest, and grow as a picture of them. That is what browsers show. Blood's `ui` puts them on other parts of a pixel in each step, so that they tremble. On Windows they aren't as smooth, because only Microsoft's compiler can change the shaders there.
- `services.patch` (Mac): while the program waits for events, the system can ask it for an answer that can't wait, also while a menu of the menu bar is open. `packages/app/native/mac/services.m` asks for what is selected, because another program wants to have that. Blood's `ui` only tells of what has happened.
- `sideways.patch` (Linux): a wheel that tilts and two fingers scroll to the sides too, and both directions come in one event. Fingers also say when they begin and when they have let go, and go as far as in Chromium. Blood's `ui` only knows up and down there.
- `sizes-windows.patch` (Windows): the window is sharp at 125 % and 150 %, and when somebody has zoomed, whatever size it has. The picture gets exactly the pixels of the window. Blood's `ui` makes whole points of the window's size first, so at 150 % every third width gives a picture with a pixel too many, and the system squeezes it into the window.
- `states-linux.patch` (Linux): a program can put its window away and make it as large as the screen allows, which lines of its menus do, and can ask whether the window fills the screen, where it has no menu bar. Blood's `ui` can only make a window fill the screen.
- `steady-linux.patch` (Linux): a window doesn't flash on a computer without a graphics card, and a letter that somebody types is there in half of the time. The driver that comes with the app doesn't copy into the picture of a window, so what `redraw.patch` keeps is painted there, and the window waits until X11 has read that picture, because the next one is drawn into the same memory. This driver also works out all of a shader for each pixel, so `gt_page_ways.h` finds where round corners, lines and shadows change nothing and a much smaller shader does, and what isn't in the part that is drawn at all. Blood's `ui` shows gray windows in between, for up to half of the time while a page scrolls. `steady.c` compares both ways of drawing pixel by pixel.
- `stripes-windows.patch` (Windows): a text can ask for letters with gray edges, by saying that it is on light and on dark ground. Chrome gives letters red and blue edges on the page, but not in panels, dialogs and menus in front of it. Blood's `ui` gives them to all letters or to none.
- `themed.patch` (Linux): under X11 the pointers are those of the person's own theme, in the size that the desktop has for them, as in Chromium. `gt_page_cursors.h` reads their files. Blood's `ui` takes the small black and white ones that every X server has in a font.
- `touch.patch`, `touch-linux.patch` for Linux and `touch-windows.patch` for Windows: a window hears of the fingers on a touch screen, and of a pen that touches one, each with a number, its place and the time. It gets them as an event of kind 22, which `ui/ui_touch.h` explains. Blood's `ui` listens to none of them, so Windows makes a mouse of a finger, which selects text where it should scroll, and under Wayland nothing happens at all.
- `wayland-scale.patch` (Linux): the window is as sharp on a screen with 125 % or 150 % as on one with 200 %. `gt_page_scale.h` asks a desktop with Wayland for the exact scale, and makes as many pixels as the window has on the screen. Blood's `ui` only knows whole scales there, so it draws everything at 200 %, and the desktop makes that smaller. Under X11 the window has all of its pixels too, and not one more or less. `scale.c` tries it with a desktop that only answers.
- `wayland-title.patch` (Linux): the window is sharp at 125 % and 150 % on GNOME too. Only a window of Wayland is that, and GNOME leaves its title, its buttons and its edges to the program. `gt_page_title.h` has them drawn by libdecor, a library that comes with GNOME and draws them like those of other programs. It is only loaded where a screen has such a scale, or where there is no X11. Everywhere else `gnome.patch` decides. Blood's `ui` shows a window without all of that there.
- `wayland-window.patch` (Linux): a program can ask for the name by which others find its window under Wayland, as `x11-window.patch` has the number for X11. So the system's panels for files stay in front of it there too. Blood's `ui` never asks the desktop for that name.
- `words.patch` (Linux): input methods, with which people write Chinese, Japanese or Korean. `gt_page_words.h` asks IBus about each key while somebody writes, under X11 and Wayland, and the window gets what it makes of them, with the unfinished word and the place for its list. Blood's `ui` only speaks a protocol of Wayland's own, and is built without that.
- `x11-window.patch` (Linux): a program can ask for the number that X11 has for its window, and how many pixels are a point there. So the system's panels for files belong to it, as they can on Windows, and `packages/drops/native` hears what is dragged over it. The window also gets an icon for title bars and lists of windows, and its class as desktops know it from their lists of apps. Blood's `ui` keeps both numbers to itself, has no icons, and begins the class with a capital letter.
- `zoom.patch` (all systems): what is in a window can be zoomed from 25 % to 500 % as in a browser, and the window keeps its size. Blood's `ui` stops at 75 % and 200 %, and on Windows and Linux it makes the window itself larger or smaller, up to 160 %.

They go in by the order of their names.

`pnpm alone` puts them on when a package uses `ui`, so build and test what is seen in a window with it:

```sh
pnpm alone view.native
pnpm alone page.native blood build page.native.main -o /tmp/gtpage
```

`pnpm check` does the same for all packages. A plain `blood` command in the repository takes Blood's own `ui` from `package.lock`. That is enough to check and lint, because the patches leave its functions and types alone.

The system compiles the changed shaders when a window opens for the first time on a machine, which takes about 0.2 seconds, and keeps the result. Xcode can compile them beforehand for an app that is given to others: `mac/shaders_metallib.inc` in `ui` says how it finds the result.

## After an update of Blood

When a new version has changed the same places, the script stops and names the patch. To renew it:

```sh
node tools/ui/ui.mjs /tmp/ui          # stops at the patch that doesn't fit
cd /tmp/ui                            # make its changes by hand, each is marked with "GT Page"
git diff > .../gt-page/tools/ui/colors.patch
```

The folder has a Git commit for Blood's own version and for each patch that went in.

## Screen readers on Windows and Linux

Only the Mac has somebody who answers them, `packages/access/native/mac`. On the other two a screen reader finds a window with nothing in it. This is what they would need. None of it is a patch of `ui`.

What a window has for a screen reader is known on every system: `access`, `access.live`, `access.texts`, `access.seen` and `access.doc` know what each thing is, what it is called and holds, where its lines, words and letters are, what is selected, and what has changed since the last time. `access.mac` says that in the words of the Mac, and `access.native` passes it on. So each system needs a package like `access.mac`, and the functions of `access/native/other/access.c`. They ask `gt_access_asked` for one thing at a time, and get JSON. What somebody wants to be done comes out of `Link.wishes`, and the loop of the window already does it.

**Windows** asks through UI Automation.

- `ui` has a provider (`win/uia_win.c`). It knows 14 roles, which become 12 control types, with a name, a help text, a value, and whether they are on, switched off or have the focus. Headings are texts without a level, and there are no links, menus, tabs, trees, tables, sliders, landmarks, nor anything that opens, and no text with lines.
- Ours can answer first: `blood_win_hwnd_for_host(host)` gives the window, and whoever subclasses it gets `WM_GETOBJECT` before `ui` does. Nobody has asked before that message comes. Providers that say `ProviderOptions_UseComThreading`, as those of `ui` do, are called on the thread of the window, where the box can be opened.
- Each thing is an `IRawElementProviderSimple` and an `IRawElementProviderFragment`, and the page is an `IRawElementProviderFragmentRoot`. What they can do are the patterns Invoke, Toggle, Value, RangeValue, ExpandCollapse, Selection, SelectionItem, Grid, GridItem, Table, TableItem and ScrollItem.
- Fields and the document need `ITextProvider2` and `ITextRangeProvider`, with the units letter, word, line, paragraph and document. `access.texts` has all of these.
- The events are those for the focus, for properties, for the structure, `Text_TextChanged`, `Text_TextSelectionChanged`, `LiveRegionChanged`, and `UiaRaiseNotificationEvent` for what is announced.
- What Chrome gives for each element there is in its `ui/accessibility/platform/ax_platform_node_win.cc`, and in `ax_platform_node_textrangeprovider_win.cc` for texts.

**Linux** asks through AT-SPI, on D-Bus.

- What `ui` has (`linux/a11y_linux.c`) is switched off with `UI_LINUX_A11Y_ENABLED`. It sends a few signals on the session's bus, in a form that nobody reads, and has no objects that somebody could ask.
- `org.a11y.Bus.GetAddress` on the session's bus tells where the bus for this is. `IsEnabled` and `ScreenReaderEnabled` of `org.a11y.Status` say whether anybody wants to know something, so nothing has to happen before.
- Then the app registers with `org.a11y.atspi.Socket.Embed`, and has an object for each thing with the interfaces `Accessible` and `Component`. Some have `Action`, `Value`, `Text`, `EditableText`, `Selection`, `Table`, `TableCell`, `Hypertext`, `Hyperlink` or `Document` too. `Cache` gives all of them at once.
- The signals are those of `org.a11y.atspi.Event.Object`, such as `StateChanged`, `TextChanged`, `TextCaretMoved`, `TextSelectionChanged`, `ChildrenChanged`, `PropertyChange` and `Announcement`.
- `Window.watch_fd` of `ui` wakes the loop when something comes in, so the answers can come from the thread of the window.
- Nobody knows where a window is on a screen with Wayland. Places can only be told within the window there.
- What Chrome gives is in its `ui/accessibility/platform/ax_platform_node_auralinux.cc`. GTK 4 talks to the bus without another library, in `gtk/a11y`.

Both can be checked as the Mac is: the program asks its own window for everything, and that is compared with what Chrome gives for the same page on that system. `packages/access/native/trial` does it on the Mac.

Blood and `ui` are under the [MIT license](https://github.com/anomalyco/blood/blob/main/LICENSE).

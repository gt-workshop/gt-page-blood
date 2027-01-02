// What scenes find again and again and nobody has to mend: why it is so, and how to tell.

/** What differs in the lines that the comparison says about a moment, each with its sign. `--full` says them twice. */
const signed = (said) => [
  ...new Set(
    said.filter((line) => /^\s+[-+…]|more (?:places|lines)/.test(line))
  ),
];

const BAR =
  /^\s+[-+] section\.linkbar … style="left: (?<left>[\d.]+)px; top: (?<top>[\d.]+)px/;
const NOTE = /^\s+- .*\barticle\.(?:[\w-]+\.)*note\b/;
/** Only how much room there is above a note. */
const ROOM =
  /^\s+[-+] article\.(?:[\w-]+\.)*note style="--note-space: [\d.]+px"$/;
const LINK = /^\s+- (?:a href="https?:|link ")/;
const SIZE = [
  /^\s+[-+] (?:button|input|combobox) .*"(?:(?:Increase|Decrease) f|F)ont size"/,
  /^\s+[-+] (?:button … (?:disabled|\(nothing\))|StaticText "[\d.]+"|… 1 more lines)$/,
];
/** The field for the font size with one number in the original and another one in the new version. */
const OTHER_SIZE =
  /^\s+[-+] (?:input … value="[\d.]+"|combobox "Font size" value="[\d.]+" .*|StaticText "[\d.]+")$/;

/** What only says how far something is scrolled, and where the selection is for that reason. */
const SCROLLED =
  /^\s+[-+] (?:(?:div|article)\.[\w.-]+ \(scrolled\)=|from |to |caret )/;
const isOnlyScrolled = (lines) =>
  lines.some((line) => line.includes('(scrolled)=')) &&
  lines.every((line) => SCROLLED.test(line));
const isOnNote = (one) => /^a note|^anything: "[^"“]+[a-z]“/.test(one);
const isInText = (one) => /^(?:click|drag from|the menu at) /.test(one);
/** As many pixels as two cursors have at most, one where it was and one where it is. */
const CURSORS = 300;
const PICTURE = /^\s*picture +(?<count>\d+)/m;

/**
 * `fits` gets the `scene`, the `lines` that differ, the `parts` of the page that they are in, how many pixels do as
 * `count`, and what somebody `did` in a scene that chance made up, with what came of it.
 */
const KNOWN = [
  {
    // A second click at the same point meets something else then.
    why: 'When no note is chosen any more, all go back to their places. In the original, Chrome scrolls after the lower edge of the text then, which moves down with them, and the text jumps.',
    fits: ({ lines, did }) =>
      did.some(isOnNote) &&
      (did.at(-1).startsWith('click twice ')
        ? lines.some((line) => line.includes('(scrolled)='))
        : isOnlyScrolled(lines)),
  },
  {
    why: 'The browser scrolls by itself while somebody drags something to an edge, on the real clock.',
    fits: ({ lines, did }) =>
      did.at(-1)?.startsWith('drag ') && isOnlyScrolled(lines),
  },
  {
    why: 'Nobody has clicked into the text, and something comes back there. Chrome draws the cursor in front of it, and the new version puts it behind, where one goes on writing.',
    fits: ({ parts, count, did }) =>
      parts.join() === 'picture' &&
      count < CURSORS &&
      /Undo|Redo|Mod\+(?:Shift\+)?z/.test(did.at(-1)) &&
      !did.some(isInText),
  },
  {
    why: 'Nobody has clicked into the text, so Chrome’s cursor is in front of the first line in the original. An arrow key moves it into the line, which the browser then shows with the room that a title asks for.',
    fits: ({ lines, did }) =>
      did.at(-1)?.startsWith('press Arrow') &&
      !did.some(isInText) &&
      isOnlyScrolled(lines),
  },
  {
    why: 'Behind a component in a line, the original makes a link of the wrong letters when somebody types an address, because it doesn’t count the edges of the component.',
    fits: ({ scene, lines, did }) =>
      JSON.stringify(scene.blocks ?? []).includes('"mdx_span"') &&
      // A space or Enter, which a recipe writes as \n, ends the address.
      did.slice(-2).some((one) => /^type ".*(?:\s|\\n)/.test(one)) &&
      lines.some((line) => LINK.test(line)),
  },
  {
    why: 'Chrome lays a text out once more when the font for code arrives, and then a comma behind a component in a line can stand a pixel farther away. The original gets that font at the start, and the new version when something needs it.',
    fits: ({ scene, parts, count, did }) =>
      JSON.stringify(scene.blocks ?? []).includes('"mdx_span"') &&
      !did.length &&
      parts.join() === 'picture' &&
      count < CURSORS,
  },
  {
    why: 'The original draws the name of a component in a line a moment after the notes have got their places. When the name moves a word to the next line, the note for that word stays one line too high.',
    fits: ({ scene, lines }) =>
      JSON.stringify(scene.blocks ?? []).includes('"mdx_span"') &&
      lines.length > 0 &&
      lines.every((line) => ROOM.test(line)),
  },
  {
    why: 'The bar of a link may stand up to a pixel beside its place, so it stays where it first was on its way there. The original measures once more on that way.',
    fits({ lines }) {
      const bars = lines.map((line) => BAR.exec(line)?.groups);
      return (
        bars.length === 2 &&
        bars.every(Boolean) &&
        bars[0].left === bars[1].left &&
        Math.abs(bars[0].top - bars[1].top) <= 1
      );
    },
  },
  {
    why: 'After a note that a finger has touched goes away, the original shows the next one as if the finger were on it, because it knows notes only by their place in the list.',
    fits: ({ scene, lines, parts }) =>
      scene.device &&
      parts.every((part) => part === 'picture' || part === 'pointed') &&
      lines.some((line) => NOTE.test(line)),
  },
  {
    why: 'When there is more or less room for the text, such as beside Google’s comments, it can get another size. The original says how large it was before, until something else changes.',
    fits: ({ lines }) =>
      lines.some((line) => line.includes('combobox "Font size"')) &&
      lines.every((line) => OTHER_SIZE.test(line)),
  },
  {
    why: 'The original switches the font size off during the first word of a line, because it can’t find a text yet that Android’s keyboard is still composing.',
    fits: ({ scene, lines }) =>
      scene.device?.system === 'android' &&
      lines.some((line) => /^\s+- .*"Font size".* disabled/.test(line)) &&
      lines.every((line) => SIZE.some((one) => one.test(line))),
  },
  {
    why: 'The original puts the caret behind the end of a word that Android’s keyboard has just made shorter, and the browser refuses that.',
    fits: ({ scene, lines }) =>
      scene.device?.system === 'android' &&
      lines.length > 0 &&
      lines.every((line) =>
        /^\s+- uncaught: Failed to execute 'collapse' on 'Selection': The offset \d+ is larger/.test(
          line
        )
      ),
  },
];

/**
 * Why what was found in a scene may stay as it is, if that is known of every moment. `moments` have what was `said` about
 * each, in which `parts` something differs, and the `recipe` of a scene that chance made up.
 */
export function known(scene, moments) {
  const reasons = moments.map(({ said, parts = [], recipe = [] }) => {
    const moment = {
      scene,
      parts,
      lines: signed(said),
      count: Number(said.join('\n').match(PICTURE)?.groups.count ?? 0),
      did: recipe.flatMap((line) => /^a step +(.*)$/.exec(line)?.[1] ?? []),
    };
    return KNOWN.find(({ fits }) => fits(moment))?.why;
  });
  return reasons.every(Boolean) ? reasons[0] : undefined;
}

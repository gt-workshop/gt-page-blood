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
const SIZE = [
  /^\s+[-+] (?:button|input|combobox) .*"(?:(?:Increase|Decrease) f|F)ont size"/,
  /^\s+[-+] (?:button … (?:disabled|\(nothing\))|StaticText "[\d.]+"|… 1 more lines)$/,
];
/** The field for the font size with one number in the original and another one in the new version. */
const OTHER_SIZE =
  /^\s+[-+] (?:input … value="[\d.]+"|combobox "Font size" value="[\d.]+" .*|StaticText "[\d.]+")$/;

/** `fits` gets the scene, the lines that differ and the parts of the page that they are in. */
const KNOWN = [
  {
    why: 'When no note is chosen any more, all go back to their places. In the original, Chrome scrolls after the lower edge of the text then, which moves down with them, and the text jumps.',
    fits: ({ steps = [] }, lines) =>
      steps.some(({ name }) => name === 'a note') &&
      lines.some((line) => line.includes('(scrolled)=')) &&
      lines.every((line) =>
        /^\s+[-+] (?:div\.scroll-page \(scrolled\)=|from |to |caret )/.test(
          line
        )
      ),
  },
  {
    why: 'The bar of a link may stand up to a pixel beside its place, so it stays where it first was on its way there. The original measures once more on that way.',
    fits(_, lines) {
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
    fits: ({ device }, lines, parts) =>
      device &&
      parts.every((part) => part === 'picture' || part === 'pointed') &&
      lines.some((line) => NOTE.test(line)),
  },
  {
    why: 'When there is more or less room for the text, such as beside Google’s comments, it can get another size. The original says how large it was before, until something else changes.',
    fits: (_, lines) =>
      lines.some((line) => line.includes('combobox "Font size"')) &&
      lines.every((line) => OTHER_SIZE.test(line)),
  },
  {
    why: 'The original switches the font size off during the first word of a line, because it can’t find a text yet that Android’s keyboard is still composing.',
    fits: ({ device }, lines) =>
      device?.system === 'android' &&
      lines.some((line) => /^\s+- .*"Font size".* disabled/.test(line)) &&
      lines.every((line) => SIZE.some((one) => one.test(line))),
  },
  {
    why: 'The original puts the caret behind the end of a word that Android’s keyboard has just made shorter, and the browser refuses that.',
    fits: ({ device }, lines) =>
      device?.system === 'android' &&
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
 * each, and in which `parts` something differs.
 */
export function known(scene, moments) {
  const reasons = moments.map(({ said, parts = [] }) => {
    const lines = signed(said);
    return KNOWN.find(({ fits }) => fits(scene, lines, parts))?.why;
  });
  return reasons.every(Boolean) ? reasons[0] : undefined;
}

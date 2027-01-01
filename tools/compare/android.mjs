// The keyboard on the screen of a phone with Android. It composes each word until something else comes, and its keys don't
// say which ones they are. Nearly everything is written like that there, which an editor has to cope with.

/** What belongs to the word that is being composed. */
const isInWord = (character) => /[\p{L}\p{M}\p{N}'’]/u.test(character);

/** Steps of a person that end a word. Scrolling or turning the phone doesn't. */
const ENDS = [
  ...['click', 'clickText', 'clickAt', 'tap', 'touch', 'select', 'drag'],
  ...['press', 'keyDown', 'paste', 'write', 'choose', 'walk', 'compose'],
  ...['go', 'reload', 'back', 'leave'],
];

/** The steps of ./person.mjs that are others with this keyboard. `pace` is the time between two keys. */
export function android({ steps, page, devtools, time, after, pace }) {
  let word = '';

  /** Presses one of its keys, which does something only through `act` or by a command of the browser. */
  async function key(act, commands) {
    const one = { key: 'Unidentified', windowsVirtualKeyCode: 229 };
    const send = (type, more) =>
      devtools.send('Input.dispatchKeyEvent', { type, ...one, ...more });
    await send('rawKeyDown', { commands });
    await act?.();
    await send('keyUp');
  }
  function compose(text) {
    word = text;
    return devtools.send('Input.imeSetComposition', {
      text,
      selectionStart: text.length,
      selectionEnd: text.length,
    });
  }
  async function finish() {
    if (!word) return;
    const text = word;
    word = '';
    await devtools.send('Input.insertText', { text });
  }

  const ending = ENDS.map((name) => {
    const act = steps[name];
    return [
      name,
      async (...given) => {
        await finish();
        await act(...given);
      },
    ];
  });
  const others = Object.fromEntries(ending);
  return {
    ...others,

    async type(text, options) {
      for (const character of text) {
        if (character === '\n') {
          await finish();
          await page.keyboard.press('Enter');
        } else if (isInWord(character))
          await key(() => compose(word + character));
        else
          await key(async () => {
            await finish();
            await devtools.send('Input.insertText', { text: character });
          });
        await time.pass(pace);
      }
      await after(options);
    },

    /** Only Backspace is another one. The rest are keys that somebody has plugged in. */
    async press(combination, options = {}) {
      if (combination !== 'Backspace')
        return others.press(combination, options);
      for (let i = 0; i < (options.times ?? 1); i++) {
        if (i) await time.pass(pace);
        if (word) await key(() => compose([...word].slice(0, -1).join('')));
        else await key(undefined, ['deleteBackward']);
      }
      await after(options);
    },
  };
}

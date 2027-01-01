/**
 * Lets somebody who was never here write before GT Page runs, on the blank page that `page.opening_html` puts behind the
 * frame. Everybody else sees the frame alone until then. `early.js` finds out who is new.
 *
 * This only knows plain text, new lines and what is selected, and whatever isn't typing does nothing. Once GT Page is here,
 * `page.web.first_words` types all of it into the first document, in one go, so that nobody notices.
 */
{
  const { body, currentScript, documentElement } = document;
  const { userAgent } = navigator;
  const template = currentScript.previousElementSibling;
  const program = document.querySelector('script[type=module]');
  /** What a browser does for typing. WebKit has no name for what `mend` asks for. */
  const TYPING =
    /^(insert(Text|Paragraph|CompositionText|FromComposition|ReplacementText)|delete|history|$)/;
  /** How long both halves of a key can take, in milliseconds. */
  const KEY = 10;
  /** The same for a word with an input method. Android doesn't always say when somebody is done, as `doc.web` knows too. */
  const WORD = /Android/.test(userAgent) ? 5000 : Infinity;
  /** When GT Page can't be on its way any more. Somebody with 60 kbit/s has it by then. */
  const TOO_LONG = 20_000;

  const failed = new Promise((fail) =>
    addEventListener(
      'error',
      ({ target, filename }) => {
        if (target === program || filename === program.src) fail();
      },
      true
    )
  );

  const begin = () => {
    // GT Page runs already, or it begins with something else than its first document.
    if (!template.isConnected || location.pathname !== '/') return;
    const frame = body.firstElementChild;
    const [sheet, warning] = template.content.children;
    const field = sheet.querySelector('.ProseMirror');
    frame.querySelector('.editor-area').append(sheet);
    // Until now nobody could use anything here. The rest still has to wait.
    frame.inert = false;
    frame.removeAttribute('aria-busy');
    for (const part of frame.querySelectorAll(
      '.topbar, .library, .toolbar-frame'
    ))
      part.inert = true;
    // The notes get their room, as `page.frame` decides.
    if (innerWidth >= 900 && !('writingHidden' in documentElement.dataset))
      sheet.firstElementChild.dataset.suggestions = 'true';

    const over = new AbortController();
    const on = (target, names, listener) => {
      for (const name of names.split(' '))
        target.addEventListener(name, listener, { signal: over.signal });
    };
    let isComposing = false;
    let writtenAt = -KEY;
    on(field, 'keydown beforeinput', () => (writtenAt = performance.now()));
    on(field, 'compositionstart compositionend blur', ({ type }) => {
      isComposing = type === 'compositionstart';
    });
    /** Whether somebody has typed a no-break space, as Option and Space do on a Mac. */
    let hasHardSpace = false;
    on(field, 'beforeinput', (event) => {
      if (!TYPING.test(event.inputType)) event.preventDefault();
      hasHardSpace ||= event.data?.includes('\xa0');
    });
    on(field, 'dragover drop', (event) => event.preventDefault());
    // Some browsers take the last paragraph away together with its text.
    const mend = ({ inputType }) => {
      if (!field.querySelector('p') && !inputType.startsWith('history'))
        document.execCommand('formatBlock', false, 'p');
    };
    on(field, 'input', mend);
    // Nothing of this is saved yet.
    on(globalThis, 'beforeunload', (event) => {
      if (field.textContent) event.returnValue = true;
    });

    /** Says that GT Page doesn't come, or why it can't start. What is there can still be copied. */
    const fail = (problem) => {
      if (over.signal.aborted) return;
      field.contentEditable = 'false';
      field.parentNode.removeAttribute('style');
      if (problem) warning.textContent = problem;
      frame.append(warning);
    };
    failed.then(fail);
    const limit = setTimeout(fail, TOO_LONG);

    globalThis.firstWords = {
      hasWords: () => field.textContent !== '',
      fail,
      /**
       * Takes what is written here as soon as nobody is in the middle of a key or a word, in three parts: what is selected,
       * and what comes before and after it.
       */
      async take() {
        clearTimeout(limit);
        while (performance.now() - writtenAt < (isComposing ? WORD : KEY))
          await new Promise((done) => setTimeout(done, KEY));
        over.abort();
        const lines = (around) =>
          Array.from(around.childNodes, (node) => node.textContent).join('\n');
        let text = lines(field);
        // WebKit makes one of the space before the cursor when somebody splits a line there. GT Page doesn't.
        if (!hasHardSpace) text = text.replaceAll('\xa0', ' ');
        const selection = getSelection();
        const places = ['anchor', 'focus'].map((end) => {
          const node = selection[end + 'Node'];
          if (!field.contains(node)) return text.length;
          const before = new Range();
          before.setStart(field, 0);
          before.setEnd(node, selection[end + 'Offset']);
          return lines(before.cloneContents()).length;
        });
        const [from, to] = [Math.min(...places), Math.max(...places)];
        field.textContent = '';
        // Firefox would go on to undo what was written here, and lose the cursor.
        if (/Firefox/.test(userAgent))
          for (const yes of [false, true]) field.contentEditable = yes;
        // Where a browser can move the field without taking the focus away, it goes on as the one of the document, and a
        // screen reader has nothing to say about it.
        documentElement.moveBefore?.(field, null);
        return {
          before: text.slice(0, from),
          selected: text.slice(from, to),
          after: text.slice(to),
          isBackward: places[0] > places[1],
          field: documentElement.moveBefore && field,
        };
      },
    };
    field.contentEditable = 'true';
    field.focus();
    document.execCommand('defaultParagraphSeparator', false, 'p');
  };
  globalThis.firstVisit?.then(begin);
}

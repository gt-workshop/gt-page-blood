// The clipboard of a browser. Each browser that runs without a window has one of its own, so scenes that are played
// at the same time in several browsers don't disturb each other, or the clipboard of whoever runs them.
/** The text that is there before a scene. It still is after somebody has copied or cut an empty selection. */
export const NOTHING = '(nothing was copied)';

/** What Windows wants around a piece of HTML. Whoever pastes it there gets all of that from Chrome, and from our app. */
const [BEFORE, AFTER] = [
  '<html>\r\n<body>\r\n<!--StartFragment-->',
  '<!--EndFragment-->\r\n</body>\r\n</html>',
];
export const pack = (html) => `${BEFORE}${html}${AFTER}`;
/** The piece itself, whether it is packed or not. */
export const unpack = (html) =>
  html.startsWith(BEFORE) && html.endsWith(AFTER)
    ? html.slice(BEFORE.length, -AFTER.length)
    : html;

const PAGE = `<!doctype html><title>Another program</title><div contenteditable>text</div>`;

/** Opens a page that stands for another program, which copies and pastes without changing anything. */
export async function openClipboard(browser) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.route('**/*', (route) =>
    route.fulfill({ contentType: 'text/html', body: PAGE })
  );
  await page.goto('http://localhost:1/');
  await page.evaluate(() => {
    const field = document.querySelector('div');
    window.given = {};
    window.got = [];
    document.addEventListener('copy', (event) => {
      event.preventDefault();
      for (const [type, text] of Object.entries(window.given))
        event.clipboardData.setData(type, text);
    });
    document.addEventListener('paste', (event) => {
      event.preventDefault();
      const { clipboardData: data } = event;
      window.got = [...data.types].map((type) => [type, data.getData(type)]);
      for (const { name, type, size } of data.files)
        window.got.push([type, `${name}, ${size} bytes`]);
    });
    field.focus();
    getSelection().selectAllChildren(field);
  });
  const TYPES = { text: 'text/plain', html: 'text/html' };
  return {
    /** Copies `{ text, html }`, or data of other types by their name. */
    async write(content) {
      await page.bringToFront();
      await page.evaluate(
        (given) => {
          window.given = given;
        },
        Object.fromEntries(
          Object.entries(content).map(([type, text]) => [
            TYPES[type] ?? type,
            text,
          ])
        )
      );
      await page.keyboard.press('ControlOrMeta+c');
    },
    /** What someone would paste now, as a list of types and texts. */
    async read() {
      await page.bringToFront();
      await page.evaluate(() => {
        window.got = [];
      });
      await page.keyboard.press('ControlOrMeta+v');
      return page.evaluate(() => window.got);
    },
  };
}

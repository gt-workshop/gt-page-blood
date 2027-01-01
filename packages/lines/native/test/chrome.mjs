// Lays paragraphs out in Chrome, and says where everything in them is. See paragraphs.mjs for what a paragraph is.
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { root } from './ours.mjs';

export const FONTS = {
  text: 'KatagamiText-s.p.0pcx5ymlqbm5x.woff2',
  italic: 'KatagamiText_Italic-s.p.2k9c1o9it6lv2.woff2',
  mono: 'KatagamiMono-s.3ab16mv8-q1q8.woff2',
};
const PAGE = `<!doctype html><meta charset=utf-8><style>
  @font-face { font-family: 'Katagami Text'; src: url(/fonts/${FONTS.text}); font-weight: 100 900 }
  @font-face { font-family: 'Katagami Text'; src: url(/fonts/${FONTS.italic}); font-weight: 100 900; font-style: italic }
  @font-face { font-family: 'Katagami Mono'; src: url(/fonts/${FONTS.mono}); font-weight: 100 700 }
  html, body { margin: 0 }
  #it { position: absolute; left: 0; top: 0 }
  .box { display: inline-block }
</style><div id=it></div>`;

/**
 * Opens Chrome as it is on a screen with `scale` pixels to a CSS pixel. Playwright's own way to ask for a scale lays
 * pages out without it, which puts letters in other places.
 */
export async function openChrome(scale = 2) {
  const { chromium } = createRequire(join(root, 'apps/desktop/package.json'))(
    'playwright-core'
  );
  const browser = await chromium.launch({
    channel: 'chrome',
    args: [
      `--force-device-scale-factor=${scale}`,
      '--window-size=1600,1600',
      '--hide-scrollbars',
    ],
  });
  const page = await (await browser.newContext({ viewport: null })).newPage();
  await page.route('**/*', async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/')
      return route.fulfill({ contentType: 'text/html', body: PAGE });
    const body = await readFile(join(root, 'apps/page/public', pathname)).catch(
      () => undefined
    );
    return body
      ? route.fulfill({ contentType: 'font/woff2', body })
      : route.fulfill({ status: 404 });
  });
  await page.goto('http://lines.test/');
  await page.evaluate(async () => {
    const all = [
      '16px "Katagami Text"',
      'italic 16px "Katagami Text"',
      '16px "Katagami Mono"',
    ];
    await Promise.all(all.map((font) => document.fonts.load(font)));
  });
  return {
    page,
    close: () => browser.close(),
    layOut: (paragraphs) => page.evaluate(measure, paragraphs),
  };
}

/** Runs in the page. */
function measure(paragraphs) {
  const root = document.getElementById('it');
  const rectOf = (r) => [r.left, r.top, r.width, r.height];
  const SPACES = {
    collapse: ['normal', 'nowrap'],
    keep: ['pre-wrap', 'pre'],
    break: ['break-spaces', 'break-spaces'],
    lines: ['pre-line', 'pre-line'],
  };
  const dress = (element, look) => {
    const s = element.style;
    s.fontFamily = look.family ? "'Katagami Mono'" : "'Katagami Text'";
    s.fontWeight = look.weight;
    s.fontStyle = look.italic ? 'italic' : 'normal';
    s.fontSize = `${look.size}px`;
    s.letterSpacing = `${look.spacing}px`;
    s.lineHeight = look.height === 'normal' ? 'normal' : look.height;
    s.fontVariantNumeric = look.tabular ? 'tabular-nums' : 'normal';
    s.fontVariantLigatures = look.ligatures ? 'normal' : 'none';
    s.fontFeatureSettings = look.forms.length
      ? look.forms.map((f) => `"${f}"`).join()
      : 'normal';
    s.whiteSpace = SPACES[look.space][look.wraps ? 0 : 1];
    if (!look.wraps) s.textWrapMode = 'nowrap';
    s.overflowWrap = {
      never: 'normal',
      word: 'break-word',
      anywhere: 'anywhere',
    }[look.breaks];
    s.tabSize = look.tab;
  };
  const align = (element, value) => {
    element.style.verticalAlign =
      typeof value === 'number' ? `${value}px` : value;
  };
  return paragraphs.map((p) => {
    root.replaceChildren();
    const s = root.style;
    s.cssText = '';
    dress(root, p.look);
    s.width = `${p.width}px`;
    const r = p.rules;
    s.textAlign = r.align;
    s.textIndent = `${r.indent}px`;
    s.direction = r.rtl ? 'rtl' : 'ltr';
    s.textWrapStyle = r.balance;
    if (r.ellipsis) {
      s.overflow = 'hidden';
      s.textOverflow = 'ellipsis';
    }
    if (r.lines) {
      s.display = '-webkit-box';
      s.webkitBoxOrient = 'vertical';
      s.webkitLineClamp = r.lines;
      s.overflow = 'hidden';
    }
    const nodes = [];
    const spans = [];
    const open = [root];
    let at = 0;
    for (const part of p.parts) {
      const parent = open.at(-1);
      if (part.text !== undefined) {
        const node = parent.appendChild(document.createTextNode(part.text));
        nodes.push({ node, at });
        at += part.text.length;
      } else if (part.open) {
        const span = document.createElement('span');
        const o = part.open;
        dress(span, o.look);
        align(span, o.align);
        span.style.margin = `0 ${o.marginEnd}px 0 ${o.marginStart}px`;
        span.style.padding = `${o.over}px ${o.end}px ${o.under}px ${o.start}px`;
        parent.append(span);
        open.push(span);
        spans.push(span);
      } else if (part.close) open.pop();
      else if (part.box) {
        const box = document.createElement('span');
        box.className = 'box';
        box.style.width = `${part.box.width}px`;
        box.style.height = `${part.box.height}px`;
        align(box, part.box.align);
        parent.append(box);
        nodes.push({ box, at });
        at += 1;
      } else {
        parent.append(document.createElement('br'));
        at += 1;
      }
    }
    const range = document.createRange();
    const chars = [];
    for (const { node, box, at } of nodes) {
      if (box) {
        chars.push([at, [rectOf(box.getBoundingClientRect())]]);
        continue;
      }
      const text = node.data;
      for (let i = 0; i < text.length; ) {
        const end = i + (text.codePointAt(i) > 0xffff ? 2 : 1);
        range.setStart(node, i);
        range.setEnd(node, end);
        chars.push([at + i, [...range.getClientRects()].map(rectOf)]);
        i = end;
      }
    }
    // Where a place in the whole text is in the page, and the other way round.
    const place = (i) => {
      let found = nodes.find(
        (n) => n.node && i >= n.at && i <= n.at + n.node.data.length
      );
      return found && [found.node, i - found.at];
    };
    const back = (node, offset) => {
      const text = nodes.find((n) => n.node === node);
      if (text) return text.at + offset;
      // Beside a box or a line break: before or after one of the children.
      const child = node.childNodes[offset];
      const inside = (c) =>
        nodes.find(
          (n) => c === n.node || c === n.box || c.contains?.(n.node ?? n.box)
        );
      if (child && inside(child)) return inside(child).at;
      const last = node.childNodes[offset - 1];
      const before =
        last &&
        nodes.findLast(
          (n) =>
            last === n.node ||
            last === n.box ||
            last.contains?.(n.node ?? n.box)
        );
      return before
        ? before.at + (before.node ? before.node.data.length : 1)
        : -1;
    };
    const answers = (p.questions ?? []).map((q) => {
      if (q.point) {
        // Outside of the paragraph, Chrome looks for a place in the whole page.
        if (!root.contains(document.elementFromPoint(...q.point))) return null;
        const c = document.caretPositionFromPoint(...q.point);
        return c ? back(c.offsetNode, c.offset) : -1;
      }
      if (q.span !== undefined)
        return [...spans[q.span].getClientRects()].map(rectOf);
      const [a, b] = [place(q.range[0]), place(q.range[1])];
      if (!a || !b) return null;
      range.setStart(...a);
      range.setEnd(...b);
      return [...range.getClientRects()].map(rectOf);
    });
    const { height } = root.getBoundingClientRect();
    return { height, chars, answers };
  });
}

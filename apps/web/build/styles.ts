/** Puts stylesheets together, and leaves out the rules that a page can't use. */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import {
  bundleAsync,
  transform,
  type Selector,
  type SelectorComponent,
  type Targets,
} from 'lightningcss';
import { BROWSERS } from './scripts.ts';

const targets = (browsers: string[]): Targets =>
  Object.fromEntries(
    browsers.map((browser) => {
      const [, name, major, minor] = /^([a-z]+)(\d+)\.?(\d*)$/.exec(browser)!;
      return [name, (Number(major) << 16) | (Number(minor) << 8)];
    })
  );

/**
 * One stylesheet out of several, in this order. `address` says what the
 * address of a file such as `/gt-logo.svg` has become. What the oldest of
 * these browsers don't know is written in another way for them.
 */
export async function join(
  paths: string[],
  address: (file: string) => string,
  browsers = BROWSERS
): Promise<string> {
  const entry = resolve('styles.css');
  const { code } = await bundleAsync({
    filename: entry,
    minify: true,
    targets: targets(browsers),
    resolver: {
      read: (path) =>
        path === entry
          ? paths.map((one) => `@import ${JSON.stringify(one)};`).join('\n')
          : readFileSync(path, 'utf8'),
      resolve: (path, from) => resolve(dirname(from), path),
    },
    visitor: {
      // Some name a file by where it is, in a folder of public files.
      Url: (url) => ({
        ...url,
        url: address(url.url.replace(/^.*\/public(?=\/)/, '')),
      }),
    },
  });
  return code.toString();
}

/** The rules of a stylesheet that could be about something in this markup. */
export function trim(css: string, markup: string[]) {
  const seen = new Markup(markup);
  const { code } = transform({
    filename: 'trimmed.css',
    code: Buffer.from(css),
    visitor: {
      Rule: {
        style: ({ value }) =>
          value.selectors.some((one) => seen.couldMatch(one)) ? undefined : [],
      },
      // Some of the others in a rule that stays can go too.
      Selector: (one) => (seen.couldMatch(one) ? undefined : []),
    },
  });
  const left = code.toString();
  const animations = Array.from(
    left.matchAll(/@keyframes ([\w-]+)/g),
    ([, name]) => name!
  );
  // This pass drops what is empty now, and animations that nothing runs.
  return transform({
    filename: 'trimmed.css',
    code,
    minify: true,
    unusedSymbols: animations.filter(
      (name) => !new RegExp(`animation[^;}]*\\b${name}\\b`).test(left)
    ),
  }).code.toString();
}

/** The styles of a page, as tags for its head and for the end of its body. */
export type Styles = { head: string; end: string };

/**
 * The styles of a page whose script can show more than its HTML. The rules for
 * that HTML come first, and all rules at the end. So a browser can draw the page
 * when half of it is here, and the script finds everything in place, because it
 * runs after the end. The fonts stay where they are, or they would load again.
 */
export function inTwoSteps(css: string, first: string[]): Styles {
  const font = /@font-face\{[^}]*\}/g;
  const fonts = (css.match(font) ?? []).join('');
  const rules = css.replace(font, '');
  return {
    head: `<style>${fonts}</style><style data-first>${trim(rules, first)}</style>`,
    end: `<script type="text/css">${rules}</script><script>${SWAP}</script>`,
  };
}
const SWAP =
  "document.querySelector('style[data-first]').textContent=document.currentScript.previousSibling.textContent";

/** What there is in the markup that a page can show, wherever it is. */
class Markup {
  private tags = new Set(['html', 'head', 'body']);
  private classes = new Set<string>();
  /** The values of each attribute. */
  private attributes = new Map<string, Set<string>>();

  constructor(markup: string[]) {
    for (const [, tag, given] of markup
      .join('')
      .matchAll(/<([a-z][\w-]*)((?:\s+[\w:-]+(?:="[^"]*")?)*)\s*\/?>/gi)) {
      this.tags.add(tag!.toLowerCase());
      for (const [, name, value = ''] of given!.matchAll(
        /([\w:-]+)(?:="([^"]*)")?/g
      )) {
        const values = this.attributes.get(name!) ?? new Set();
        this.attributes.set(name!, values.add(value));
        if (name === 'class')
          for (const one of value.split(/\s+/)) this.classes.add(one);
      }
    }
  }

  /**
   * Whether an element could match. This only looks at whether each part is
   * there at all, so it keeps a few rules too many, and never one too few.
   */
  couldMatch(selector: Selector): boolean {
    return selector.every((part) => this.has(part));
  }

  private has(part: SelectorComponent): boolean {
    switch (part.type) {
      case 'type':
        return this.tags.has(part.name.toLowerCase());
      case 'class':
        return this.classes.has(part.name);
      case 'id':
        return this.attributes.get('id')?.has(part.name) ?? false;
      case 'attribute': {
        const values = this.attributes.get(part.name);
        if (!values) return false;
        const { operation } = part;
        return operation?.operator !== 'equal' || values.has(operation.value);
      }
      case 'pseudo-class':
        if (part.kind === 'is' || part.kind === 'where' || part.kind === 'has')
          return part.selectors.some((one) => this.couldMatch(one));
        return true;
      default:
        return true;
    }
  }
}

/** Gives code its colors. The styles of the docs are written for the names that highlight.js uses. */
import highlighter from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import javascript from 'highlight.js/lib/languages/javascript';
import typescript from 'highlight.js/lib/languages/typescript';

highlighter.registerLanguage('bash', bash);
highlighter.registerLanguage('javascript', javascript);
highlighter.registerLanguage('typescript', typescript);

/** The markup for code, or nothing for a language without colors. */
export const color = (language: string, code: string) =>
  highlighter.getLanguage(language)
    ? highlighter.highlight(code, { language }).value
    : undefined;

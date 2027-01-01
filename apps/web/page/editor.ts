/** Starts the editor in a browser. */
import { lastFonts } from './last-fonts.ts';
import { main } from '#blood/page.web.main/page/web.js';

// A wait at the top of this file would split the editor into many more files.
void lastFonts.then(main);

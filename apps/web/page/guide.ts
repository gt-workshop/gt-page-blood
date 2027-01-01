/** Loads when someone is about to click on a link to an installer. */
import { openGuide, startGuide, type Guide } from '#blood/site.web/site/web.js';

const started = startGuide(ART);
export const open = (guide: Guide) => openGuide(started, guide);

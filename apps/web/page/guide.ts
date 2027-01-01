/** Loads when someone is about to click on a link to an installer. */
import type { Installer } from '#blood/site/site.js';
import { openGuide, startGuide } from '#blood/site.web/site/web.js';

const guide = startGuide(ART);
export const open = (installer: Installer, fromList: boolean) =>
  openGuide(guide, installer, fromList);

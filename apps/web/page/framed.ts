/** What the pages around the editor do in a browser. */
import { correctLink, followContents } from '#blood/site.web/site/web.js';
import { offer } from './guides.ts';

followContents();
void correctLink((link, installer) => {
  void import('./link.ts').then(({ redrawLink }) =>
    redrawLink(link, installer)
  );
});
if (INSTALLERS.length) offer();

/** Opens the guide to an installer when someone clicks on a link to one. */
import { offerGuides } from '#blood/site.web/site/web.js';

export const offer = () =>
  offerGuides(
    INSTALLERS,
    () => void import('./guide.ts'),
    (installer, fromList) => {
      void import('./guide.ts').then(({ open }) => open(installer, fromList));
    }
  );

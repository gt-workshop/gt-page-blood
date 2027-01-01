/** Opens the guide to an installer when someone clicks on a link to one. */
import { offerGuides } from '#blood/site.web/site/web.js';

/** Loads the guide and its picture. */
async function load() {
  const picture = new Image();
  picture.src = ART;
  const [guide] = await Promise.all([
    import('./guide.ts'),
    // Without its picture, the guide is still of use.
    picture.decode().catch(() => undefined),
  ]);
  return guide;
}

let loaded: ReturnType<typeof load> | undefined;
/** Does that once, or again after it has failed. */
function ready() {
  loaded ??= load();
  loaded.catch(() => (loaded = undefined));
  return loaded;
}

export const offer = () =>
  offerGuides(
    INSTALLERS,
    () => void ready().catch(() => undefined),
    (guide, address) =>
      void ready()
        .then(({ open }) => open(guide))
        .catch(() => undefined)
        .then(() => {
          if (address) location.assign(address);
        })
  );

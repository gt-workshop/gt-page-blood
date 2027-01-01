/** What the docs do in a browser. */
import type { Product, Searched } from '#blood/docs/docs.js';
import { start } from '#blood/docs.web/docs/web.js';

const indexes = new Map<Product, Promise<Searched[]>>();
/** What the search knows about the guides of a product. */
function index(product: Product) {
  const known = indexes.get(product);
  if (known) return known;
  const asked = fetch(INDEXES[product]).then(
    (answer) => answer.json() as Promise<Searched[]>
  );
  asked.catch(() => indexes.delete(product));
  indexes.set(product, asked);
  return asked;
}

void start({
  origin: ORIGIN,
  close: CLOSE,
  async loadSearch(product) {
    const [{ open }, guides] = await Promise.all([
      import('./search.ts'),
      index(product),
    ]);
    return (here, keys) => open(product, guides, here, keys);
  },
  loadGrader: async () => (await import('./grading.ts')).grade,
});

// Puts documents and settings into an empty browser, in the form in which the original keeps them: see
// apps/page/src/library/storage.ts. Runs in a page of the app's origin, before the app opens.
export async function store(kept) {
  for (const [name, value] of Object.entries(kept.settings))
    // The theme is the one setting that isn't written as JSON.
    localStorage.setItem(
      `gt-page-${name}`,
      name === 'theme' ? value : JSON.stringify(value)
    );
  for (const [name, value] of Object.entries(kept.raw))
    localStorage.setItem(name, value);
  for (const [name, value] of Object.entries(kept.session ?? {}))
    sessionStorage.setItem(name, value);

  /** Opens a database, makes its stores and puts the rows into them. */
  async function fill(name, version, stores) {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open(name, version);
      request.onupgradeneeded = () => {
        for (const [store, { keyPath }] of Object.entries(stores))
          request.result.createObjectStore(store, { keyPath });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const tx = db.transaction(Object.keys(stores), 'readwrite');
    for (const [store, { rows }] of Object.entries(stores))
      for (const row of rows) tx.objectStore(store).put(row);
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
    });
    db.close();
  }
  // A later version of the app may have left a database that this one can't open.
  if (kept.documents.length || kept.versions.length || kept.newer)
    await fill('gt.page', kept.newer ? 2 : 1, {
      documents: { keyPath: 'id', rows: kept.documents },
      versions: { keyPath: ['id', 'updatedAt'], rows: kept.versions },
    });
  if (kept.rules.length)
    await fill('gt-page-rules', 1, {
      rules: { keyPath: 'id', rows: kept.rules },
    });
  if (kept.full) {
    // localStorage has a limit of its own. Fill it to the last character.
    for (let size = 2 ** 22; size >= 1; size = Math.floor(size / 2))
      try {
        localStorage.setItem(
          'filler',
          (localStorage.getItem('filler') ?? '') + 'x'.repeat(size)
        );
      } catch {
        // Too much, so try half of it.
      }
  }
}

// Puts documents and settings into an empty browser, in the form in which the original keeps them: see
// apps/page/src/library/storage.ts. Runs in a page of the app's origin, before the app opens.
export async function store({ settings, raw, documents, versions }) {
  for (const [name, value] of Object.entries(settings))
    // The theme is the one setting that isn't written as JSON.
    localStorage.setItem(
      `gt-page-${name}`,
      name === 'theme' ? value : JSON.stringify(value)
    );
  for (const [name, value] of Object.entries(raw))
    localStorage.setItem(name, value);
  if (!documents.length && !versions.length) return;
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('gt.page', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('documents', { keyPath: 'id' });
      request.result.createObjectStore('versions', {
        keyPath: ['id', 'updatedAt'],
      });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const tx = db.transaction(['documents', 'versions'], 'readwrite');
  for (const item of documents) tx.objectStore('documents').put(item);
  for (const item of versions) tx.objectStore('versions').put(item);
  await new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error);
  });
  db.close();
}

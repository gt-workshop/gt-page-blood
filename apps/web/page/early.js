// Asks for the fonts that GT Page needed the last time before anything else loads. `last-fonts.ts` notes them.
try {
  for (const file of JSON.parse(localStorage.getItem('gt-page-fonts'))) {
    const link = document.createElement('link');
    link.rel = 'preload';
    link.as = 'font';
    link.crossOrigin = '';
    link.href = '/fonts/' + file;
    document.head.append(link);
  }
} catch {
  // Nobody was here before, or storage is unavailable.
}

// Opens the databases of `library.web` while the program is on its way. For somebody who was never here the browser has
// to make them, and no document is there before that. It takes 130 to 220 ms on Windows, 20 to 40 on a Mac and about 10
// on Linux. Only the database of the documents can tell who is new, for `first-words.js`: settings may be there or not.
try {
  const open = (name, stores, made) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => {
      for (const [store, keyPath] of stores)
        request.result.createObjectStore(store, { keyPath });
      made?.();
    };
    request.onsuccess = () => request.result.close();
  };
  let made;
  globalThis.firstVisit = new Promise((resolve) => (made = resolve));
  const stores = [
    ['documents', 'id'],
    ['versions', ['id', 'updatedAt']],
  ];
  open('gt.page', stores, made);
  open('gt-page-rules', [['rules', 'id']]);
} catch {
  // Storage is unavailable.
}

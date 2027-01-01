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

// Opens the databases of `library.web` while the program is on its way. For somebody who was never here the browser has to
// make them, which takes about 50 ms, and no document is there before that.
try {
  const open = (name, stores) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => {
      for (const [store, keyPath] of stores)
        request.result.createObjectStore(store, { keyPath });
    };
    request.onsuccess = () => request.result.close();
  };
  open('gt.page', [
    ['documents', 'id'],
    ['versions', ['id', 'updatedAt']],
  ]);
  open('gt-page-rules', [['rules', 'id']]);
} catch {
  // Storage is unavailable.
}

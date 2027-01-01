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

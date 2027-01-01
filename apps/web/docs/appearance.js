// Chooses light or dark before anything is shown: what the reader chose here, or else what the system says.
try {
  document.documentElement.dataset.theme =
    localStorage.getItem('gt-docs-theme') ||
    (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
} catch {
  // Without a theme it is light.
}

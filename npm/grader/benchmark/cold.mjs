// Run once per fresh Node process. Keep the grader out of static imports.
const text = process.argv[2];
const start = performance.now();
const { grade } = await import('gt-grader');
const loaded = performance.now();
const result = grade(text);
const done = performance.now();

process.stdout.write(
  JSON.stringify({
    importMs: loaded - start,
    firstGradeMs: done - loaded,
    totalMs: done - start,
    processToResultMs: done,
    result,
  })
);

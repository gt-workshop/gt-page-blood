// What a test would otherwise never hear of.

/** Fails as soon as something goes wrong in a timer, or in a promise that nobody waits for. */
export const troubleIn = (t) =>
  new Promise((_, fail) => {
    for (const kind of ['uncaughtException', 'unhandledRejection']) {
      process.on(kind, fail);
      t.after(() => process.off(kind, fail));
    }
  });

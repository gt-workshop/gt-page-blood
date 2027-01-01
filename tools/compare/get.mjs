/**
 * Asks a server of one of the two versions, and once more if that fails. A connection that was open from an earlier
 * answer may be closed in the moment in which it's used again, and then nobody has asked yet.
 */
export const get = (...request) =>
  fetch(...request).catch(() => fetch(...request));

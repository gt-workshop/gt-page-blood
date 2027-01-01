import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';

// Node tries each of the two addresses of `localhost` for half a second, and then gives up. While this program compares
// pictures, or the machine is busy, it can miss for so long that the first one has answered.
setDefaultAutoSelectFamilyAttemptTimeout(10_000);

/**
 * Asks a server of one of the two versions, and once more if that fails. A connection that was open from an earlier
 * answer may be closed in the moment in which it's used again, and then nobody has asked yet.
 */
export const get = (...request) =>
  fetch(...request).catch(() => fetch(...request));

/** Whether somebody serves a page there. Takes the whole answer, since Node waits for the rest of it for five minutes. */
export const isThere = (url) =>
  get(url).then(
    (response) => response.text().then(() => response.ok),
    () => false
  );

/** What the build knows and writes into the code. `site.ts` gives the values. */

/** The installers that the server has. */
declare const INSTALLERS: import('#blood/installers/installers.js').Installer[];
/** The address of the picture beside the guide to an installer. */
declare const ART: string;
/** The folder with the installers that were built on this machine. */
declare const BUILT: string | undefined;

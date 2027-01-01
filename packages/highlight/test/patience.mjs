// Oniguruma gives up after ten million steps back, and says then that there is no match.

/** So many milliseconds it has searched for by then, at the least. Other searches take less than one. */
const LEAST = 20;

/** Whether a search that began at this time and found nothing must have been given up. */
export const hasGivenUp = (began) => performance.now() - began > LEAST;

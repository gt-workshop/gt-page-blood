// What a random test tries. Without a setting that is the same each time, so a check only gets red when somebody has broken
// something. What nobody has tried yet comes every night on GitHub, and with these settings:
//
//   SEEDS=new    tries something new, and says its seed
//   SEED=7       tries again what a failure names. Where each seed makes one document or one life, it's only this one, and
//                SEED=7,8 makes both.
//   TIMES=10     tries ten times as much, in most tests

const { SEED, SEEDS, TIMES } = process.env;
if (SEEDS && SEEDS !== 'new')
  throw new Error(`SEEDS can only be "new". SEED=${SEEDS} tries these again`);
const given = SEED ? SEED.split(',').map(Number) : undefined;
if (given?.some((seed) => !Number.isSafeInteger(seed) || seed < 0))
  throw new Error(`SEED has to be a number, or several as in 7,8: ${SEED}`);

/** Whether somebody asks for what these seeds make. */
export const isGiven = given !== undefined;
/** Whether nobody has tried yet what comes now. */
export const isNew = !isGiven && SEEDS === 'new';

/** A new one for all that runs in this program, so that SEED alone brings all of it back. */
let fresh: number | undefined;

/** The seed of a test that has this one in every check. */
export function seedOr(usual: number): number {
  if (given) return given[0]!;
  if (!SEEDS) return usual;
  if (fresh === undefined) {
    fresh = Math.floor(Math.random() * 1_000_000_000);
    console.log(`SEED=${fresh}`);
  }
  return fresh;
}

/** The seeds of a test that makes one thing of each, and so many things in every check. */
export function seedsOr(usual: number, often: number): number[] {
  if (given) return [...given];
  const first = seedOr(usual);
  const length = often * Number(TIMES ?? 1);
  return Array.from({ length }, (_, i) => (first + i * 7919) >>> 0);
}

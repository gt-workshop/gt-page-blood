import type { DialectTerms } from '@gt-grader/en';

/** Subject vocabulary with a mostly American spelling, sense or usage. */
export const americanTerms = {
  optics: { specialist: ['polarization'] },
  microbiology: { context: ['mold'] },
  medicine: { specialist: ['ekg', 'edema'] },
  geometry: { specialist: ['trapezoid'] },
  algebra: { context: ['math'] },
  calculus: { context: ['math'] },
  poetry: { ambiguous: ['meter'] },
  court: { context: ['attorney'] },
  property: { specialist: ['deeded'] },
  credit: { specialist: ['amortize'] },
  accounting: { specialist: ['amortization'] },
  insurance: { specialist: ['deductible', 'copay', 'coinsurance'] },
  carpentry: { context: ['lumber'], specialist: ['miter', 'rabbet'] },
  plumbing: { context: ['faucet', 'wrench'] },
  metalworking: { ambiguous: ['mold'] },
  cooking: { context: ['skillet'] },
  sailing: { context: ['harbor'], specialist: ['jibe'] },
  railways: { context: ['railroad'], specialist: ['caboose', 'boxcar'] },
  aviation: { context: ['airplane'], specialist: ['airfoil'] },
  cardGames: { specialist: ['pinochle', 'solitaire'] },
  football: { context: ['football'] },
  graphicDesign: { context: ['color'] },
  painting: { context: ['watercolor'] },
} as const satisfies DialectTerms;

// Randomness as a plain function so domains can take it as a parameter and tests can seed it.
// Every shuffle in the games is this one Fisher-Yates (from the end), so seeded tests agree.

/** Uniform in [0, 1). `Math.random` in production. */
export type Rng = () => number;

/** Shuffle an array in place and return it. */
export function shuffleInPlace<T>(a: T[], rng: Rng = Math.random): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** A shuffled copy. */
export const shuffle = <T>(xs: ReadonlyArray<T>, rng: Rng = Math.random): T[] => shuffleInPlace([...xs], rng);

/** One element at random (undefined for an empty list). */
export const pickOne = <T>(xs: ReadonlyArray<T>, rng: Rng = Math.random): T => xs[Math.floor(rng() * xs.length)];

/** A short random id for cards, answers and questions. */
export const rid = (): string => crypto.randomUUID().slice(0, 8);

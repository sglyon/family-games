// Comparing what people type: case, punctuation and spacing don't count, so "Grandma!" and
// "grandma" are the same answer. Letters and digits in any script are kept.
export const normalize = (t: string): string => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Same answer, once normalized. */
export const sameText = (a: string, b: string): boolean => normalize(a) === normalize(b);

/** Trim and cut free text to `max` characters. */
export const clip = (t: string | undefined, max: number): string => (t ?? "").trim().slice(0, max);

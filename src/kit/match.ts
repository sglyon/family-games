// Checking a typed guess against an answer (Emoji Riddles, Name That Flag). Forgiving on purpose, since a 6-year-old is
// typing on a phone: case, punctuation, spacing, a leading "the"/"a"/"an", "&" for "and" and a few
// typos (more for longer answers) don't count. A guess that shares a real word with the answer, or
// is a couple of letters further off, comes back "close" so the phone can say "So close!".
import { normalize } from "./text";

export type Verdict = "right" | "close" | "no";

const ARTICLE = /^(the|a|an) /;
const SMALL = new Set(["the", "a", "an", "of", "and", "in", "on", "to", "your", "my", "is", "with", "for"]);

/** Words of an answer as the matcher sees them. */
export const words = (t: string): string[] =>
  normalize(t.replace(/&/g, " and ").replace(/['’]/g, ""))
    .replace(ARTICLE, "")
    .split(" ")
    .filter(Boolean);

/** One comparable key: words run together. */
export const key = (t: string): string => words(t).join("");

/** Plain edit distance (insert, delete, substitute), with an early exit above `cap`. */
export const distance = (a: string, b: string, cap = Infinity): number => {
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, row[j]);
    }
    if (best > cap) return cap + 1;
    prev = row;
  }
  return prev[b.length];
};

/** Typos forgiven for an answer key this long. */
export const allowance = (len: number): number => (len <= 4 ? 0 : len <= 7 ? 1 : len <= 12 ? 2 : 3);

const verdictFor = (guess: string, target: string): Verdict => {
  const g = key(guess);
  const t = key(target);
  if (!g || !t) return "no";
  const d = distance(g, t, allowance(t.length) + 2);
  if (d <= allowance(t.length)) return "right";
  if (d <= allowance(t.length) + 2 && t.length >= 4) return "close";
  if (g.length >= 3 && (t.includes(g) || g.includes(t))) return "close";
  const big = (w: string) => w.length >= 3 && !SMALL.has(w);
  const tw = new Set(words(target).filter(big));
  if (words(guess).filter(big).some((w) => tw.has(w) || [...tw].some((x) => x.length >= 5 && distance(w, x, 1) <= 1))) return "close";
  return "no";
};

const RANK: Readonly<Record<Verdict, number>> = { right: 2, close: 1, no: 0 };

/** The best verdict for `guess` against the answer and every other accepted way to say it. */
export const check = (guess: string, answer: string, also: ReadonlyArray<string> = []): Verdict =>
  [answer, ...also].map((t) => verdictFor(guess, t)).reduce((a, b) => (RANK[b] > RANK[a] ? b : a), "no" as Verdict);

/** Same answer, for de-duplicating choices: "The Zoo" and "zoo" are one. */
export const sameAnswer = (a: string, b: string): boolean => key(a) === key(b);

// ---------- hints ----------

/** Word shape: every letter or digit a blank, spaces and punctuation kept ("The Lion King" -> "___ ____ ____"). */
export const shape = (answer: string): string => answer.trim().replace(/[\p{L}\p{N}]/gu, "_");

/** First letters: each word's first letter or digit shown, the rest blanks ("T__ L___ K___"). */
export const firstLetters = (answer: string): string =>
  answer
    .trim()
    .split(/(\s+)/)
    .map((w) => {
      let shown = false;
      return w.replace(/[\p{L}\p{N}]/gu, (c) => (shown ? "_" : ((shown = true), c.toUpperCase())));
    })
    .join("");

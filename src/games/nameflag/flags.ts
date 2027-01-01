// The flag deck: the hand-written lists joined to what scripts/flags.mjs looked up. What a game can
// deal, which wrong choices to offer with a flag, and whether a typed name is the right one.
import { shuffle, type Rng } from "../../kit";
import { check, distance, key, allowance } from "../../kit/match";
import type { Target } from "../pindrop/geo";
import raw from "./flags.json";
import { ALSO, FACTS, MIXUPS, STATES, TIERS, TOO_CLOSE, TWINS } from "./lists";

export type Tier = 1 | 2 | 3;

export interface Flag extends Target {
  readonly id: string;
  readonly name: string;
  /** The picture's file name (public/flags/<art>.webp). It doesn't say whose flag it is. */
  readonly art: string;
  /** Where in the world: "West Africa". */
  readonly region: string;
  readonly capital?: string;
}

export const FLAGS = raw as unknown as ReadonlyArray<Flag>;
const BY_ID = new Map(FLAGS.map((f) => [f.id, f]));
export const flagById = (id: string): Flag => BY_ID.get(id)!;
export const isState = (id: string): boolean => id.startsWith("us-");
export const factOf = (id: string): string | null => FACTS[id] ?? null;

const pool = (ids: ReadonlyArray<string>) => ids.map(flagById);
export const STATE_FLAGS = pool(STATES);
export const WORLD_FLAGS = FLAGS.filter((f) => !isState(f.id));
export const tierFlags: Readonly<Record<Tier, ReadonlyArray<Flag>>> = { 1: pool(TIERS[1]), 2: pool(TIERS[2]), 3: pool(TIERS[3]) };
/** Every flag of the same kind: countries or states. */
const kin = (id: string): ReadonlyArray<Flag> => (isState(id) ? STATE_FLAGS : WORLD_FLAGS);

const paired = (pairs: ReadonlyArray<ReadonlyArray<string>>, a: string, b: string) => pairs.some((p) => p.includes(a) && p.includes(b));
const twinsOf = (id: string): Flag[] => TWINS.filter((p) => p.includes(id)).flatMap((p) => p.filter((x) => x !== id).map(flagById));

/** The flag among three others from `from`. Flags people mix it up with come first when `tricky`;
 *  two flags nobody could tell apart never come up together. */
export function choicesFor(id: string, from: ReadonlyArray<Flag>, tricky: boolean, rng: Rng): string[] {
  const alike = tricky ? shuffle(MIXUPS.filter((g) => g.includes(id)).flat(), rng) : [];
  const picked = [id];
  for (const x of [...alike, ...shuffle(from.map((f) => f.id), rng)]) {
    if (picked.length === 4) break;
    if (!picked.includes(x) && !picked.some((p) => paired(TOO_CLOSE, p, x))) picked.push(x);
  }
  return shuffle(picked, rng);
}

/** Without accents, so "Cote d'Ivoire" and "Türkiye" match however they're typed. */
const plain = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "");
const namesOf = (f: Flag): string[] => [f.name, ...(ALSO[f.id] ?? [])].map(plain);

/** A typed name. Slips are forgiven, unless they land nearer another flag's name (Austria isn't a
 *  misspelled Australia). "close" is only a nudge: a word in common, or a few letters off. */
export function judgeName(text: string, id: string): "right" | "close" | "no" {
  const said = plain(text);
  const typed = key(said);
  if (!typed) return "no";
  const twins = twinsOf(id);
  const mine = [flagById(id), ...twins].flatMap(namesOf);
  const off = (n: string) => distance(typed, key(n));
  const near = Math.min(...mine.filter((n) => off(n) <= allowance(key(n).length)).map(off));
  const others = kin(id).filter((f) => f.id !== id && !twins.includes(f)).flatMap(namesOf);
  if (near < Infinity && others.every((n) => off(n) >= near)) return "right";
  return mine.some((n) => check(said, n) !== "no") ? "close" : "no";
}

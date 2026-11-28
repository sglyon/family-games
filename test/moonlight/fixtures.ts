import type { Role } from "../../src/games/moonlight/rules";
import type * as V from "../../src/games/moonlight/village";

export const OPTS: V.VillageOptions = {
  foxes: 0, owl: true, dog: true, reveal: true, nightSeconds: 40, daySeconds: 120, voteSeconds: 30, narrator: false,
};

/** A village with a known deal, already past the card peek. */
export const village = (roles: Record<string, Role>, opts: Partial<V.VillageOptions> = {}): V.Village => ({
  opts: { ...OPTS, ...opts },
  order: Object.keys(roles),
  seats: Object.fromEntries(Object.entries(roles).map(([id, role]) => [id, { role, out: null }])),
  round: 0,
  peeks: {},
  phase: { _tag: "Deal", ready: [] },
});


// What Pin Drop asks for: continents and oceans, states, countries and cities. The list is written
// by scripts/maps.mjs (edit it there). A place is a spot (a city) or a shape (everything else).
import type { Target } from "./geo";
import raw from "./places.json";

export const LEVELS = ["continents", "states", "countries", "uscities", "cities"] as const;
export type Level = (typeof LEVELS)[number];

export interface Place extends Target {
  readonly id: string;
  readonly level: Level;
  readonly name: string;
  /** The state or country a city is in. */
  readonly where?: string;
  readonly emoji?: string;
  /** One most families have heard of. */
  readonly easy: boolean;
}

export const PLACES = raw as unknown as ReadonlyArray<Place>;
const BY_ID = new Map(PLACES.map((p) => [p.id, p]));
export const placeById = (id: string): Place => BY_ID.get(id)!;

/** The places a level deals from. Every level but countries and cities is the same either way. */
export const poolOf = (level: Level, famous: boolean): Place[] => PLACES.filter((p) => p.level === level && (p.easy || !famous));

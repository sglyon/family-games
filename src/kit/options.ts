// Lobby options, declared once. A game lists each option with its range and default; the spec
// gives the room its `defaultOpts` and the game a typed, clamped `parse` for whatever the lobby
// sent (phones and old saved options can send anything).
//
//   const Options = options({ turnSeconds: int(10, 180, 60), skips: bool(true), deck: oneOf(["easy", "hard"], "easy") });
//   defaultOpts: Options.defaults,
//   start(ctx, raw) { const opts = Options.parse(raw); ... }
import type { Opts } from "../protocol";

export interface Opt<T extends string | number | boolean> {
  readonly default: T;
  readonly parse: (v: unknown) => T;
}

/** A whole number, rounded and clamped to [lo, hi]; anything non-numeric gets the default. */
export const int = (lo: number, hi: number, d: number): Opt<number> => ({
  default: d,
  parse: (v) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
  },
});

/** A switch. Defaulting on, only an explicit `false` turns it off; defaulting off, only `true` turns it on. */
export const bool = (d: boolean): Opt<boolean> => ({ default: d, parse: (v) => (d ? v !== false : v === true) });

/** One of a fixed list of values (strings or numbers); anything else gets the default. */
export const oneOf = <const T extends string | number>(values: ReadonlyArray<T>, d: NoInfer<T>): Opt<T> => ({
  default: d,
  parse: (v) => (values.includes(v as T) ? (v as T) : d),
});

export type Parsed<S extends Record<string, Opt<any>>> = { readonly [K in keyof S]: S[K] extends Opt<infer T> ? T : never };

export interface OptionSpec<S extends Record<string, Opt<any>>> {
  /** What the lobby starts from (GameModule.defaultOpts). */
  readonly defaults: Opts;
  /** Clamp raw lobby options into this game's typed options. */
  readonly parse: (raw: Readonly<Record<string, unknown>>) => Parsed<S>;
}

export const options = <S extends Record<string, Opt<any>>>(spec: S): OptionSpec<S> => ({
  defaults: Object.fromEntries(Object.entries(spec).map(([k, o]) => [k, o.default])),
  parse: (raw) => Object.fromEntries(Object.entries(spec).map(([k, o]) => [k, o.parse(raw[k])])) as Parsed<S>,
});

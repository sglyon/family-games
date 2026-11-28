// The one user-facing "no". Any game rule may throw a Refusal; the room catches it and shows
// its message to the phone or TV that asked, as a toast. Anything else thrown is a bug.
import { Cause, Effect, Exit, Option, Result } from "effect";

export class Refusal extends Error {
  readonly _tag = "Refusal";
}

/** Throw a Refusal. Typed `never` so it works in expression position: `x ?? refuse("...")`. */
export function refuse(message: string): never {
  throw new Refusal(message);
}

/** Refuse unless `ok`. */
export function refuseUnless(ok: boolean, message: string): asserts ok {
  if (!ok) refuse(message);
}

/** Unwrap a pure domain decision (Result), turning its typed error into a Refusal. */
export const orRefuse = <A, E extends { readonly message: string }>(r: Result.Result<A, E>): A =>
  Result.isSuccess(r) ? r.success : refuse(r.failure.message);

/** Run a synchronous domain Effect, turning its typed failure into a Refusal. Defects rethrow. */
export const runOrRefuse = <A, E extends { readonly message: string }>(eff: Effect.Effect<A, E>): A => {
  const exit = Effect.runSyncExit(eff);
  if (Exit.isSuccess(exit)) return exit.value;
  const err = Cause.findErrorOption(exit.cause);
  if (Option.isSome(err)) return refuse(err.value.message);
  throw Cause.squash(exit.cause);
};

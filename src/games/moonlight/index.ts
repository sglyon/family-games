// Moonlight Village as a room game: the application layer between the room Durable Object
// and the Village aggregate. It checks who is allowed to ask (helper/host vs. any player),
// runs the aggregate's commands, and turns rule refusals into messages for the phone.
import { Cause, Effect, Exit, Option, Schema } from "effect";
import { ActionError, type Actor, type GameModule, type RoomCtx } from "../../types";
import { project } from "./projection";
import { MoonlightAct } from "./protocol";
import * as V from "./village";

/** What the room stores. The Village is replaced, never mutated, on each change. */
export interface MoonlightState {
  village: V.Village;
}

const int = (x: unknown, lo: number, hi: number, d: number) => {
  const n = Math.round(Number(x));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};

export const parseOptions = (raw: Record<string, unknown>): V.VillageOptions => ({
  foxes: int(raw.foxes, 0, 10, 0),
  owl: raw.owl !== false,
  dog: raw.dog !== false,
  reveal: raw.reveal !== false,
  nightSeconds: int(raw.nightSeconds, 15, 180, 40),
  daySeconds: int(raw.daySeconds, 30, 600, 180),
  voteSeconds: int(raw.voteSeconds, 15, 180, 45),
  narrator: raw.narrator !== false,
});

/** Run a Village command; a broken rule becomes an ActionError the room shows as a toast. */
const run = <A>(eff: Effect.Effect<A, V.RuleBroken>): A => {
  const exit = Effect.runSyncExit(eff);
  if (Exit.isSuccess(exit)) return exit.value;
  const err = Cause.findErrorOption(exit.cause);
  if (Option.isSome(err)) throw new ActionError(err.value.message);
  throw Cause.squash(exit.cause);
};

const dealIn = (ctx: RoomCtx) => ctx.state.order.filter((id) => ctx.state.players[id]);

export const Moonlight: GameModule<MoonlightState> = {
  id: "moonlight",
  title: "Moonlight Village",
  emoji: "🦊",
  blurb: "Sneaky foxes hide in the village. Find them before they catch everyone!",
  minPlayers: 4,
  decodeAct: Schema.decodeUnknownOption(MoonlightAct),
  defaultOpts: { foxes: 0, owl: true, dog: true, reveal: true, nightSeconds: 40, daySeconds: 180, voteSeconds: 45, narrator: true },

  start(ctx, raw) {
    return { village: run(V.create(dealIn(ctx), parseOptions(raw))) };
  },

  action(ctx, s, actor: Actor, raw) {
    const msg = raw as unknown as MoonlightAct;
    const v = s.village;
    const player = actor.kind === "player" ? actor.pid : null;
    const needPlayer = () => {
      if (!player) throw new ActionError("Use a phone for that");
      return player;
    };
    const needController = () => {
      if (!ctx.isController(actor)) throw new ActionError("Only the helper can do that");
    };
    switch (msg.a) {
      case "moonReady":
        s.village = run(V.markReady(v, needPlayer()));
        return;
      case "moonPick":
        s.village = run(V.pick(v, needPlayer(), msg.target));
        return;
      case "moonVote":
        s.village = run(V.vote(v, needPlayer(), msg.target));
        return;
      case "moonNext":
        needController();
        s.village = run(V.advance(v, ctx.now));
        return;
      case "moonAgain":
        needController();
        if (v.phase._tag !== "Over") throw new ActionError("The game isn't over yet");
        s.village = run(V.create(dealIn(ctx), v.opts));
        return;
      default:
        throw new ActionError("That's not part of this game");
    }
  },

  tick(ctx, s) {
    s.village = run(V.tick(s.village, ctx.now));
  },

  nextAlarm(s) {
    return V.nextAlarm(s.village);
  },

  // Late arrivals watch until the next deal; nothing to do on join.
  onLeave(_ctx, s, pid) {
    s.village = run(V.leave(s.village, pid));
  },

  view(ctx, s, viewer) {
    return project(s.village, viewer, ctx.isController(viewer));
  },
};

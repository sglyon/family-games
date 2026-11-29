// Moonlight Village as a room game: the application layer between the room Durable Object
// and the Village aggregate. It checks who is allowed to ask (helper/host vs. any player),
// runs the aggregate's commands, and turns rule refusals into messages for the phone.
import { Schema } from "effect";
import { askerOf, bool, int, options, refuse, rosterOf, runOrRefuse as run } from "../../kit";
import type { Actor, GameModule, RoomCtx } from "../../types";
import { project } from "./projection";
import { MoonlightAct } from "./protocol";
import * as V from "./village";

/** What the room stores. The Village is replaced, never mutated, on each change. */
export interface MoonlightState {
  village: V.Village;
}

export const Options = options({
  foxes: int(0, 10, 0),
  owl: bool(true),
  dog: bool(true),
  reveal: bool(true),
  nightSeconds: int(15, 180, 40),
  daySeconds: int(30, 600, 180),
  voteSeconds: int(15, 180, 45),
  narrator: bool(true),
});

export const parseOptions = (raw: Record<string, unknown>): V.VillageOptions => Options.parse(raw);

const dealIn = (ctx: RoomCtx) => rosterOf(ctx).ids();

export const Moonlight: GameModule<MoonlightState> = {
  id: "moonlight",
  title: "Moonlight Village",
  emoji: "🦊",
  blurb: "Sneaky foxes hide in the village. Find them before they catch everyone!",
  minPlayers: 4,
  decodeAct: Schema.decodeUnknownOption(MoonlightAct),
  defaultOpts: Options.defaults,

  start(ctx, raw) {
    return { village: run(V.create(dealIn(ctx), parseOptions(raw))) };
  },

  action(ctx, s, actor: Actor, raw) {
    const msg = raw as unknown as MoonlightAct;
    const v = s.village;
    const who = askerOf(ctx, actor);
    const needPlayer = who.player;
    const needController = who.controllerOnly;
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
        if (v.phase._tag !== "Over") refuse("The game isn't over yet");
        s.village = run(V.create(dealIn(ctx), v.opts));
        return;
      default:
        refuse("That's not part of this game");
    }
  },

  tick(ctx, s) {
    s.village = run(V.tick(s.village, ctx.now));
  },

  waitingOn: (_ctx, s) => V.waitingOn(s.village),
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

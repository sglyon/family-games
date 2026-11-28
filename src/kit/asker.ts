// Who is asking for an action: a phone (pid) or the TV (pid null), and whether they run the game
// (the host screen or the ⭐ helper). Application layers use it to authorize before calling the
// domain, so the domain only enforces game rules.
import type { Actor, RoomCtx } from "../types";
import { refuse } from "./refusal";

export interface Asker {
  readonly pid: string | null;
  readonly controller: boolean;
  /** The asking player's id, or refuse (the TV can't do this). */
  readonly player: () => string;
  /** Refuse unless the host or helper is asking. */
  readonly controllerOnly: () => void;
  /** Is this specific player asking? */
  readonly is: (pid: string | null) => boolean;
}

export const PHONE_ONLY = "Do that on your phone";
export const CONTROLLER_ONLY = "Only the host or helper can do that";

export const askerOf = (ctx: RoomCtx, actor: Actor): Asker => {
  const pid = actor.kind === "player" ? actor.pid : null;
  const controller = ctx.isController(actor);
  return {
    pid,
    controller,
    player: () => pid ?? refuse(PHONE_ONLY),
    controllerOnly: () => {
      if (!controller) refuse(CONTROLLER_ONLY);
    },
    is: (p) => pid !== null && pid === p,
  };
};

/** The viewing player's id, or null for the TV. */
export const viewerPid = (v: Actor): string | null => (v.kind === "player" ? v.pid : null);

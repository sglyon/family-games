// Fakes for unit tests: a RoomCtx and a Roster built from a plain description of the room.
//
//   const ctx = fakeRoom({ players: { mia: 0, leo: 1, ava: 0 }, vip: "mia", asleep: ["leo"], now: 1000 });
import type { Player, RoomCtx, RoomState } from "../types";
import { rosterOf, type Roster } from "./roster";

export interface FakeRoom {
  /** Player id -> team, in join order. */
  readonly players: Readonly<Record<string, number>>;
  readonly vip?: string | null;
  readonly asleep?: ReadonlyArray<string>;
  readonly now?: number;
  readonly teamCount?: number;
  /** Guest id -> the player whose phone carries them (guests must also be listed in players). */
  readonly guests?: Readonly<Record<string, string>>;
}

let blobCount = 0;

export const fakeRoom = (r: FakeRoom): RoomCtx => {
  const order = Object.keys(r.players);
  const players: Record<string, Player> = Object.fromEntries(
    order.map((id) => [id, { id, token: id, name: id, avatar: "🦊", team: r.players[id], joinedAt: 0, hostedBy: r.guests?.[id] ?? null }]),
  );
  const teamCount = r.teamCount ?? Math.max(2, ...Object.values(r.players).map((t) => t + 1));
  const vip = r.vip === undefined ? (order[0] ?? null) : r.vip;
  const state: RoomState = {
    code: "TEST", createdAt: 0, lastActivity: 0, hostToken: "host", players, order, vip, teamCount, gameId: null, game: null, lastGameOpts: {},
  };
  const asleep = new Set(r.asleep ?? []);
  const owner = (pid: string) => r.guests?.[pid] ?? pid;
  return {
    now: r.now ?? 0,
    state,
    isController: (a) => a.kind === "host" || (a.kind === "player" && owner(a.pid) === vip),
    playersOnTeam: (t) => order.map((id) => players[id]).filter((p) => p.team === t),
    activeTeams: () => [...Array(teamCount).keys()].filter((t) => order.some((id) => players[id].team === t)),
    connected: (pid) => !asleep.has(owner(pid)),
    blobs: { put: () => `blob${++blobCount}` },
  };
};

export const fakeRoster = (r: FakeRoom): Roster => rosterOf(fakeRoom(r));

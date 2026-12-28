// What each screen may see of the Village. This is the secrecy boundary: the TV and every
// phone get their own projection, built only from what that viewer is allowed to know.
import type { MoonlightView, MoonMe, MoonSeat } from "./protocol";
import type { Role } from "./rules";
import { type Village, foxesIn, isIn, lastGuarded, nightTargets, voteTargets } from "./village";

export type Viewer = { readonly kind: "host" } | { readonly kind: "player"; readonly pid: string };

const PHASE = {
  Deal: "deal", Night: "night", Morning: "morning", Day: "day", Vote: "vote", Verdict: "verdict", Over: "over",
} as const;

/** May `viewer` see the card of `seat`? */
const canSee = (v: Village, viewer: Viewer, seat: string): boolean => {
  const s = v.seats[seat];
  if (v.phase._tag === "Over") return true;
  if (s.out !== null && (v.opts.reveal || s.out.why === "left")) return true;
  if (viewer.kind !== "player" || !v.seats[viewer.pid]) return false;
  if (viewer.pid === seat) return true;
  return v.seats[viewer.pid].role === "fox" && s.role === "fox"; // foxes know each other
};

const mine = (v: Village, pid: string): MoonMe | null => {
  const seat = v.seats[pid];
  if (!seat) return null; // joined after the deal: just watching
  const role: Role = seat.role;
  const ph = v.phase;
  const inGame = isIn(v, pid);
  const fox = role === "fox";
  const night = ph._tag === "Night";
  return {
    role,
    in: inGame,
    ready: ph._tag === "Deal" && ph.ready.includes(pid),
    foxMates: fox ? v.order.filter((id) => id !== pid && v.seats[id].role === "fox") : [],
    targets: !inGame ? [] : night ? nightTargets(v, pid) : ph._tag === "Vote" ? voteTargets(v, pid) : [],
    myPick: night ? (ph.picks[pid] ?? null) : null,
    foxPicks: night && fox ? Object.fromEntries(foxesIn(v).flatMap((id) => (ph.picks[id] ? [[id, ph.picks[id]]] : []))) : {},
    peeks: role === "owl" ? [...(v.peeks[pid] ?? [])] : [],
    lastGuarded: night && role === "dog" ? lastGuarded(v, pid) : null,
    myBallot: ph._tag === "Vote" ? (ph.ballots[pid] ?? null) : null,
  };
};

export const project = (v: Village, viewer: Viewer, controller: boolean): MoonlightView => {
  const ph = v.phase;
  const seats: MoonSeat[] = v.order.map((id) => {
    const s = v.seats[id];
    return { id, out: s.out?.why ?? null, outRound: s.out?.round ?? null, role: canSee(v, viewer, id) ? s.role : null };
  });
  const roles = Object.values(v.seats).map((s) => s.role);
  const phaseMs =
    ph._tag === "Night" ? v.opts.nightSeconds * 1000 : ph._tag === "Day" ? v.opts.daySeconds * 1000 : ph._tag === "Vote" ? v.opts.voteSeconds * 1000 : 0;
  return {
    kind: "moonlight",
    phase: PHASE[ph._tag],
    round: v.round,
    opts: { reveal: v.opts.reveal, nightSeconds: v.opts.nightSeconds, daySeconds: v.opts.daySeconds, voteSeconds: v.opts.voteSeconds, narrator: v.opts.narrator },
    deck: { foxes: roles.filter((r) => r === "fox").length, owl: roles.includes("owl"), dog: roles.includes("dog") },
    deadline: ph._tag === "Night" || ph._tag === "Day" || ph._tag === "Vote" ? ph.deadline : null,
    phaseMs,
    seats,
    ready: ph._tag === "Deal" ? [...ph.ready] : [],
    nightDone: ph._tag === "Night" ? Object.keys(ph.picks).filter((id) => isIn(v, id)).length : 0,
    voted: ph._tag === "Vote" ? Object.keys(ph.ballots) : [],
    morning: ph._tag === "Morning" ? { caught: ph.caught, saved: ph.saved } : null,
    verdict: ph._tag === "Verdict" ? { chosen: ph.chosen, counts: ph.counts.map((c) => ({ ...c })), ballots: { ...ph.ballots } } : null,
    won: ph._tag === "Over" ? ph.winner : ph._tag === "Morning" || ph._tag === "Verdict" ? ph.won : null,
    controller,
    me: viewer.kind === "player" ? mine(v, viewer.pid) : null,
  };
};

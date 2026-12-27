// Photo Hunt: the domain model. Pure functions on one immutable aggregate (PhotoHunt); no room,
// sockets, storage, clock or randomness of its own. Photos themselves are never in here: the room
// keeps the image bytes, and the game only holds each photo's id.
//
// Ubiquitous language:
//   challenge – the card the TV calls out: "Find something red!".
//   hunt      – the clock is running and everyone is off finding it and taking a photo.
//   entrant   – who hands in a photo: each player, or in team play each team ("team:<n>"). A
//               teammate's photo replaces the last one their team took.
//   snap      – a photo handed in for a challenge (its id, its entrant, who pressed the button).
//   gallery   – the TV shows the round's photos one at a time, without names ("show").
//   vote      – everyone taps their favorite photo that isn't their own (or their team's).
//   hidden    – the host took a photo off the screens. It scores nothing and is never shown again.
//   best shot – the photo with the most votes in a round. Every round's best shot is kept for the
//               end-of-game wall; the rest are thrown away when the next round starts.
import { type Seen, freshFirst, Clock, Collect, refuse, Scores, shuffle, type Rng, type Roster } from "../../kit";
import { CHALLENGES, deckOf, type Challenge, type DeckChoice } from "./challenges";

export type Phase = "hunt" | "show" | "vote" | "results" | "over";
export type People = Pick<Roster, "ids" | "teamOf" | "connected" | "activeTeams" | "members">;

export interface Rules {
  readonly rounds: number;
  /** Seconds to find it and snap it. */
  readonly seconds: number;
  /** One photo per team instead of one per player. */
  readonly teams: boolean;
  readonly deck: DeckChoice;
}

/** A player id, or "team:<n>" in team play. */
export type Entrant = string;

export interface Snap {
  readonly id: string;
  readonly by: Entrant;
  /** Who took it (in team play, which teammate). */
  readonly pid: string;
  readonly hidden: boolean;
}

/** A closed round, kept for scoring and the end-of-game wall. */
export interface RoundRecord {
  readonly round: number;
  readonly challenge: number;
  readonly snaps: ReadonlyArray<Snap>;
  /** Voter pid -> snap id. */
  readonly votes: Readonly<Record<string, string>>;
}

export interface PhotoHunt {
  readonly rules: Rules;
  readonly phase: Phase;
  readonly round: number; // 1-based
  readonly deck: ReadonlyArray<number>; // challenge indices still to play, next first
  readonly challenge: number;
  /** Who must hand in a photo this round, and what they handed in. */
  readonly hunt: Collect.Window<Snap>;
  /** This round's photos in gallery order, from the gallery on. */
  readonly shown: ReadonlyArray<Snap>;
  readonly showTimer: Clock.Timer;
  readonly showMs: number; // per photo
  readonly vote: Collect.Window<string>;
  /** Closed rounds, oldest first. This round is the last one from results on. */
  readonly past: ReadonlyArray<RoundRecord>;
}

export const MIN_PLAYERS = 2;
export const VOTE_MS = 30_000;
export const POINTS = { found: 1, vote: 1 } as const;

export const teamKey = (t: number): Entrant => `team:${t}`;
export const teamOfKey = (k: Entrant): number | null => (k.startsWith("team:") ? Number(k.slice(5)) : null);

export const challengeOf = (g: PhotoHunt): Challenge => CHALLENGES[g.challenge];

/** Who a player hands photos in for: themselves, or their team. */
export const entrantOf = (g: Pick<PhotoHunt, "rules">, pid: string, people: Pick<People, "teamOf">): Entrant | null => {
  if (!g.rules.teams) return pid;
  const t = people.teamOf(pid);
  return t === null ? null : teamKey(t);
};

/** Players behind an entrant. */
export const membersOf = (k: Entrant, people: Pick<People, "members">): ReadonlyArray<string> => {
  const t = teamOfKey(k);
  return t === null ? [k] : people.members(t);
};

/** An entrant is awake if any of its players is. */
const awake = (people: Pick<People, "connected" | "members">) => (k: Entrant) => membersOf(k, people).some(people.connected);

/** Seconds per photo in the gallery: slower for a few, quicker for a big room (about 30 s in all). */
export const perPhotoMs = (n: number): number => (n <= 8 ? 3500 : Math.max(1500, Math.round(30_000 / n)));

export const snapOf = (g: PhotoHunt, id: string): Snap | undefined =>
  g.shown.find((s) => s.id === id) ?? Collect.entries(g.hunt).map(([, s]) => s).find((s) => s.id === id);

export const visible = (snaps: ReadonlyArray<Snap>): Snap[] => snaps.filter((s) => !s.hidden);

/** Entrants who have a photo in this round. */
export const inNow = (g: PhotoHunt): string[] => Collect.entries(g.hunt).map(([k]) => k);

// ---------- scoring (derived from the closed rounds, so hiding a photo later just re-scores) ----------

export interface RoundScore {
  readonly counts: Readonly<Record<string, number>>; // snap id -> votes
  readonly winners: ReadonlyArray<string>; // snap ids with the most votes (the only photo wins alone)
  readonly deltas: Readonly<Record<Entrant, number>>;
}

export function scoreRound(r: RoundRecord): RoundScore {
  const shown = visible(r.snaps);
  const counts: Record<string, number> = Object.fromEntries(shown.map((s) => [s.id, 0]));
  for (const v of Object.values(r.votes)) if (v in counts) counts[v]++;
  const top = Math.max(0, ...Object.values(counts));
  const winners = shown.length === 1 ? [shown[0].id] : top > 0 ? shown.filter((s) => counts[s.id] === top).map((s) => s.id) : [];
  const deltas: Record<Entrant, number> = {};
  for (const s of shown) deltas[s.by] = (deltas[s.by] ?? 0) + POINTS.found + counts[s.id] * POINTS.vote;
  return { counts, winners, deltas };
}

export const points = (g: PhotoHunt): Scores.Points =>
  g.past.reduce<Scores.Points>((acc, r) => Object.entries(scoreRound(r).deltas).reduce((a, [k, n]) => Scores.addPoints(a, k, n), acc), {});

/** Who is on the scoreboard: every player, or every team that is playing or has points. */
export const entrants = (g: PhotoHunt, people: Pick<People, "ids" | "activeTeams">): Entrant[] => {
  if (!g.rules.teams) return [...people.ids()];
  const scored = Object.keys(points(g)).flatMap((k) => (teamOfKey(k) === null ? [] : [teamOfKey(k)!]));
  return [...new Set([...people.activeTeams(), ...scored])].sort((a, b) => a - b).map(teamKey);
};

export const standings = (g: PhotoHunt, people: Pick<People, "ids" | "activeTeams">) => Scores.standings(points(g), entrants(g, people));

/** Every round's best shot (the first on a tie), for the end-of-game wall. */
export const bestShots = (g: PhotoHunt): Array<{ round: number; challenge: number; snap: Snap; votes: number }> =>
  g.past.flatMap((r) => {
    const sc = scoreRound(r);
    const snap = r.snaps.find((s) => s.id === sc.winners[0] && !s.hidden);
    return snap ? [{ round: r.round, challenge: r.challenge, snap, votes: sc.counts[snap.id] ?? 0 }] : [];
  });

/** Photo ids still in use: this round's (until the next one starts) and every round's best shot. */
export function liveIds(g: PhotoHunt): string[] {
  const now = g.phase === "hunt" ? Collect.entries(g.hunt).map(([, s]) => s) : g.phase === "over" ? [] : visible(g.shown);
  return [...new Set([...now.map((s) => s.id), ...bestShots(g).map((b) => b.snap.id)])];
}

// ---------- phases ----------

/** Draw the next challenge, reshuffling the deck once it runs out. */
function draw(g: Pick<PhotoHunt, "rules" | "deck">, rng: Rng, avoid: number | null): { challenge: number; deck: number[] } {
  let rest = [...g.deck];
  if (!rest.length) {
    rest = shuffle(deckOf(g.rules.deck), rng);
    if (rest[0] === avoid && rest.length > 1) rest.push(rest.shift()!);
  }
  const [challenge, ...more] = rest;
  return { challenge, deck: more };
}

const openHunt = (g: PhotoHunt, people: People, now: number): PhotoHunt => ({
  ...g,
  phase: "hunt",
  hunt: Collect.open<Snap>(g.rules.teams ? people.activeTeams().map(teamKey) : people.ids(), now, g.rules.seconds * 1000),
  shown: [],
  showTimer: Clock.stopped,
  vote: Collect.open<string>([], now, null),
});

const toResults = (g: PhotoHunt): PhotoHunt => ({
  ...g,
  phase: "results",
  vote: { ...g.vote, timer: Clock.stopped },
  past: [...g.past, { round: g.round, challenge: g.challenge, snaps: g.shown, votes: g.vote.box }],
});

/** Everyone who has at least one photo they may vote for. */
const votersFor = (g: PhotoHunt, people: People): string[] => {
  const shown = visible(g.shown);
  return people.ids().filter((pid) => {
    const mine = entrantOf(g, pid, people);
    return shown.some((s) => s.by !== mine);
  });
};

function openVote(g: PhotoHunt, people: People, now: number): PhotoHunt {
  const voters = votersFor(g, people);
  if (visible(g.shown).length <= 1 || !voters.length) return toResults({ ...g, showTimer: Clock.stopped });
  return { ...g, phase: "vote", showTimer: Clock.stopped, vote: Collect.open<string>(voters, now, VOTE_MS) };
}

function closeHunt(g: PhotoHunt, now: number, rng: Rng): PhotoHunt {
  const shown = shuffle(Collect.entries(g.hunt).map(([, s]) => s), rng);
  const showMs = perPhotoMs(shown.length);
  const closed = { ...g, hunt: { ...g.hunt, timer: Clock.stopped }, shown, showMs };
  if (!shown.length) return toResults(closed);
  return { ...closed, phase: "show", showTimer: Clock.running(now, shown.length * showMs) };
}

// ---------- commands ----------

export function newGame(rules: Rules, people: People, now: number, rng: Rng, seen: Seen = []): PhotoHunt {
  const { challenge, deck } = draw({ rules, deck: freshFirst(deckOf(rules.deck), String, seen, rng) }, rng, null);
  const g: PhotoHunt = {
    rules, phase: "hunt", round: 1, deck, challenge,
    hunt: Collect.open<Snap>([], now, null), shown: [], showTimer: Clock.stopped, showMs: 0,
    vote: Collect.open<string>([], now, null), past: [],
  };
  return openHunt(g, people, now);
}

/** Hand in a photo (already stored by the room under `id`). Taking another replaces it. */
export function snap(g: PhotoHunt, pid: string, id: string, people: People, now: number, rng: Rng): PhotoHunt {
  if (g.phase !== "hunt") refuse("Time's up! Wait for the next challenge");
  const by = entrantOf(g, pid, people) ?? refuse("Join a team first");
  const hunt = Collect.put(g.hunt, by, { id, by, pid, hidden: false }, "You're in next round");
  return closeIfDone({ ...g, hunt }, people, now, rng);
}

const closeIfDone = (g: PhotoHunt, people: People, now: number, rng: Rng): PhotoHunt =>
  g.phase === "hunt" && inNow(g).length > 0 && Collect.isClosed(g.hunt, now, awake(people)) ? closeHunt(g, now, rng) : g;

/** Vote for a favorite photo; can be changed until voting closes. Not your own (or your team's). */
export function castVote(g: PhotoHunt, pid: string, snapId: string, people: People, now: number): PhotoHunt {
  if (g.phase !== "vote") refuse("Voting is closed");
  const s = visible(g.shown).find((x) => x.id === snapId) ?? refuse("That photo is gone");
  if (s.by === entrantOf(g, pid, people)) refuse(g.rules.teams ? "That's your team's photo! Pick another one" : "That's your photo! Pick another one");
  const vote = Collect.put(g.vote, pid, snapId, "You're in next round");
  const next = { ...g, vote };
  return Collect.isClosed(vote, now, people.connected) ? toResults(next) : next;
}

/** Apply the clocks: the hunt, the gallery and the vote. */
export function tick(g: PhotoHunt, people: People, now: number, rng: Rng): PhotoHunt {
  switch (g.phase) {
    case "hunt": return Clock.expired(g.hunt.timer, now) ? closeHunt(g, now, rng) : closeIfDone(g, people, now, rng);
    case "show": return Clock.expired(g.showTimer, now) ? openVote(g, people, now) : g;
    case "vote": return Collect.isClosed(g.vote, now, people.connected) ? toResults(g) : g;
    default: return g;
  }
}

export const nextAlarm = (g: PhotoHunt): number | null =>
  g.phase === "hunt" ? Collect.alarmAt(g.hunt) : g.phase === "show" ? Clock.alarmAt(g.showTimer) : g.phase === "vote" ? Collect.alarmAt(g.vote) : null;

/** Host or helper: stop hunting now and show what came in. */
export function stopHunt(g: PhotoHunt, now: number, rng: Rng): PhotoHunt {
  if (g.phase !== "hunt") refuse("The hunt is over");
  return closeHunt(g, now, rng);
}

/** Host or helper: skip the rest of the gallery and vote. */
export function voteNow(g: PhotoHunt, people: People, now: number): PhotoHunt {
  if (g.phase !== "show") refuse("Not showing photos right now");
  return openVote(g, people, now);
}

/** Host or helper: close voting now. */
export function revealNow(g: PhotoHunt): PhotoHunt {
  if (g.phase !== "vote") refuse("Not voting right now");
  return toResults(g);
}

/** Host or helper: a different challenge (this one is too hard here). Photos so far are dropped. */
export function newChallenge(g: PhotoHunt, people: People, now: number, rng: Rng): PhotoHunt {
  if (g.phase !== "hunt") refuse("You can only change the challenge while hunting");
  const { challenge, deck } = draw(g, rng, g.challenge);
  return openHunt({ ...g, challenge, deck }, people, now);
}

/** Host or helper: take a photo off every screen for good. It scores nothing and its votes are dropped. */
export function hide(g: PhotoHunt, id: string): PhotoHunt {
  const mark = (ss: ReadonlyArray<Snap>) => ss.map((s) => (s.id === id ? { ...s, hidden: true } : s));
  const known = g.shown.some((s) => s.id === id) || g.past.some((r) => r.snaps.some((s) => s.id === id));
  if (!known) refuse("That photo is gone");
  const dropVotes = <T extends Collect.Window<string>>(w: T): T =>
    Object.entries(w.box).filter(([, v]) => v === id).reduce((acc, [p]) => Collect.take(acc, p) as T, w);
  return {
    ...g,
    shown: mark(g.shown),
    vote: g.phase === "vote" ? dropVotes(g.vote) : g.vote,
    past: g.past.map((r) => ({ ...r, snaps: mark(r.snaps) })),
  };
}

/** After the results: the next challenge, or the final wall after the last round. */
export function next(g: PhotoHunt, people: People, now: number, rng: Rng): PhotoHunt {
  if (g.phase !== "results") refuse("Finish this round first");
  if (g.round >= g.rules.rounds) return { ...g, phase: "over", shown: [] };
  const { challenge, deck } = draw(g, rng, g.challenge);
  return openHunt({ ...g, round: g.round + 1, challenge, deck }, people, now);
}

export function playAgain(g: PhotoHunt, people: People, now: number, rng: Rng): PhotoHunt {
  if (g.phase !== "over") refuse("The game isn't over yet");
  const { challenge, deck } = draw(g, rng, g.challenge);
  return openHunt({ ...g, round: 1, challenge, deck, past: [] }, people, now);
}

/** A player left: stop waiting for them, drop their unfinished vote, close what's now complete. */
export function removePlayer(g: PhotoHunt, pid: string, people: People, now: number, rng: Rng): PhotoHunt {
  if (g.phase === "hunt" && !g.rules.teams && g.hunt.seated.includes(pid)) {
    const box = g.hunt.box[pid];
    return closeIfDone({ ...g, hunt: box ? { ...g.hunt, seated: g.hunt.seated.filter((p) => p !== pid) } : Collect.unseat(g.hunt, pid) }, people, now, rng);
  }
  if (g.phase === "vote" && g.vote.seated.includes(pid)) {
    const vote = Collect.unseat(g.vote, pid);
    return Collect.isClosed(vote, now, people.connected) ? toResults({ ...g, vote }) : { ...g, vote };
  }
  return g;
}

/** Players the game is waiting on: anyone whose photo (or team's photo) isn't in, or who hasn't voted. */
export function waitingOn(g: PhotoHunt, people: People): string[] {
  if (g.phase === "hunt") return Collect.waiting(g.hunt, awake(people)).flatMap((k) => membersOf(k, people).filter(people.connected));
  if (g.phase === "vote") return Collect.waiting(g.vote, people.connected);
  return [];
}

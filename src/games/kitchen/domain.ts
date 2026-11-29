// The Royal Kitchen: the domain model. Pure rules, no sockets, no room, no clock or randomness of
// its own (the caller passes `now`, an `Rng` and who's awake), so every rule is unit-testable.
//
// Ubiquitous language:
//   cook        – a good cook. Most of the table. Cooks win by serving 5 yummy dishes, or by
//                 kicking the Goblin King out of the kitchen.
//   goblin      – a sneaky goblin in disguise. Goblins know each other and who the King is.
//   king        – the Goblin King, a goblin. Wins with the goblins: 6 yucky dishes, or being made
//                 Sous Chef once 3 yucky dishes are on the board. In big kitchens (7+) the King
//                 doesn't know who the goblins are.
//   Head Chef   – passes round the table. Picks a Sous Chef to cook with.
//   Sous Chef   – the Head Chef's partner, if the table votes yes.
//   pantry      – the face-down pile of ingredient cards: 6 yummy, 11 yucky.
//   cooking     – the Head Chef secretly draws 3, throws one away and passes 2; the Sous Chef
//                 throws one away and the last one is served as a dish.
//   chaos       – three "no" votes in a row: the top card is served by itself.
//   powers      – some yucky dishes give the Head Chef a power: peek in the pantry, taste test
//                 a player (see their side), choose the next Head Chef, or kick someone out.
//
// The game is one aggregate (KitchenGame). Every command checks its own preconditions and throws a
// Refusal for a user-facing "no"; the module (index.ts) only decides who may ask for it.
import { Ballots, refuse, shuffle, type Rng } from "../../kit";

export type { Rng };
export type Present = (pid: string) => boolean;

export type Role = "cook" | "goblin" | "king";
export type Side = "cooks" | "goblins";
export type Card = "yummy" | "yucky";
export type Power = "peek" | "taste" | "pick" | "kick";

export type Phase =
  | "deal" // look at your secret card
  | "nominate" // the Head Chef picks a Sous Chef
  | "vote" // everyone votes yes or no on the pair
  | "voteResult" // the votes are shown
  | "chefDraw" // the Head Chef holds 3 cards
  | "sousPick" // the Sous Chef holds 2 cards
  | "served" // a dish goes on the board
  | "power" // the Head Chef uses a power
  | "over";

export type How =
  | "yummy" // 5 yummy dishes
  | "yucky" // 6 yucky dishes
  | "kingKicked" // the King was kicked out
  | "kingCrowned" // the King became Sous Chef after 3 yucky dishes
  | "kingLeft"; // the King left the room

export interface Rules {
  /** Yucky dishes give the Head Chef powers. Off for a simpler first game. */
  readonly powers: boolean;
}

export type Note =
  | { readonly kind: "peek"; readonly round: number; readonly cards: ReadonlyArray<Card> }
  | { readonly kind: "taste"; readonly round: number; readonly target: string; readonly side: Side };

export interface VoteRecord {
  readonly head: string;
  readonly sous: string;
  readonly ballots: Readonly<Record<string, boolean>>;
  readonly passed: boolean;
}

export interface Served {
  readonly card: Card;
  readonly by: "chefs" | "chaos";
  readonly power: Power | null;
}

export interface PowerUse {
  readonly kind: Power;
  readonly target: string | null; // who it was used on, once used
}

export interface KitchenGame {
  rules: Rules;
  seated: string[]; // seating order: everyone dealt in
  roles: Record<string, Role>;
  out: Record<string, "kicked" | "left">;
  seen: string[]; // looked at their card
  phase: Phase;
  round: number; // one per Head Chef turn
  marker: number; // index in seated of whose turn it is to be Head Chef in the rotation
  head: string;
  sous: string | null; // the nominee, then the Sous Chef
  specialNext: string | null; // the Head Chef chosen with the "pick" power
  lastHead: string | null; // the last pair that cooked can't be picked as Sous Chef
  lastSous: string | null;
  ballots: Record<string, boolean>;
  lastVote: VoteRecord | null;
  chaos: number; // "no" votes in a row
  pantry: Card[];
  bin: Card[]; // thrown away
  hand: Card[];
  yummy: number;
  yucky: number;
  served: Served | null;
  power: PowerUse | null;
  tasted: string[];
  notes: Record<string, Note[]>;
  notKing: string[]; // made Sous Chef after 3 yucky dishes, so everyone knows they aren't the King
  winner: { side: Side; how: How } | null;
  autoAt: number | null; // when the TV moves on by itself
}

export const MIN_PLAYERS = 5;
export const MAX_PLAYERS = 10;
export const YUMMY_TO_WIN = 5;
export const YUCKY_TO_WIN = 6;
export const KING_DANGER = 3; // yucky dishes before a King Sous Chef wins
export const CHAOS_AT = 3;
export const DECK = { yummy: 6, yucky: 11 } as const;
/** How long the vote and dish reveals stay up before the game moves on. */
export const SHOW_MS = 7_000;

// ---------- tables ----------

/** How many goblins (the King included) for n players: 2 for 5-6, 3 for 7-8, 4 for 9-10. */
export const goblinCount = (n: number): number => Math.max(2, Math.ceil(n / 2) - 1);

/** Does the King know who the goblins are? Only in small kitchens. */
export const kingKnows = (n: number): boolean => n <= 6;

/** The power each yucky dish gives (index = yucky dishes - 1). The 6th wins. */
export const powerBoard = (n: number): ReadonlyArray<Power | null> =>
  n <= 6 ? [null, null, "peek", "kick", "kick", null]
  : n <= 8 ? [null, "taste", "pick", "kick", "kick", null]
  : ["taste", "taste", "pick", "kick", "kick", null];

export const sideOf = (r: Role): Side => (r === "cook" ? "cooks" : "goblins");

// ---------- reading ----------

export const isIn = (g: KitchenGame, pid: string) => g.seated.includes(pid) && !(pid in g.out);
export const alive = (g: KitchenGame) => g.seated.filter((p) => !(p in g.out));
export const roleOf = (g: KitchenGame, pid: string): Role | null => g.roles[pid] ?? null;
export const kingOf = (g: KitchenGame) => g.seated.find((p) => g.roles[p] === "king")!;

/** Who a player knows is on the goblins' side (besides themselves). */
export function teammates(g: KitchenGame, pid: string): string[] {
  const r = g.roles[pid];
  if (r === "goblin") return g.seated.filter((p) => p !== pid && g.roles[p] !== "cook");
  if (r === "king" && kingKnows(g.seated.length)) return g.seated.filter((p) => g.roles[p] === "goblin");
  return [];
}

/** Who the Head Chef may pick as Sous Chef. */
export function sousChoices(g: KitchenGame): string[] {
  const live = alive(g);
  const ok = live.filter((p) => p !== g.head && p !== g.lastSous && (live.length <= 5 || p !== g.lastHead));
  return ok.length ? ok : live.filter((p) => p !== g.head);
}

/** Who the Head Chef may use a power on right now. */
export function powerChoices(g: KitchenGame): string[] {
  if (g.phase !== "power" || !g.power || g.power.target !== null) return [];
  const others = alive(g).filter((p) => p !== g.head);
  switch (g.power.kind) {
    case "peek": return [];
    case "taste": return others.filter((p) => !g.tasted.includes(p));
    case "pick":
    case "kick": return others;
  }
}

/** Players the game is waiting on right now (shared-phone nudges and turn pushes). None of
 *  these give anything away: who is Head Chef or Sous Chef is public. */
export function waitingOn(g: KitchenGame, present: Present): string[] {
  const one = (p: string | null) => (p && present(p) ? [p] : []);
  switch (g.phase) {
    case "deal": return Ballots.waitingOn(g.seated, (p) => g.seen.includes(p), present);
    case "nominate": return one(g.head);
    case "vote": return Ballots.waitingOn(alive(g), Ballots.inBox(g.ballots), present);
    case "chefDraw": return one(g.head);
    case "sousPick": return one(g.sous);
    case "power": return g.power?.target === null || g.power?.kind === "peek" ? one(g.head) : [];
    default: return [];
  }
}

// ---------- commands ----------

const dealPantry = (rng: Rng): Card[] =>
  shuffle([...Array<Card>(DECK.yummy).fill("yummy"), ...Array<Card>(DECK.yucky).fill("yucky")], rng);

export function newGame(rules: Rules, players: readonly string[], now: number, rng: Rng): KitchenGame {
  if (players.length < MIN_PLAYERS) refuse(`The Royal Kitchen needs at least ${MIN_PLAYERS} players`);
  const seated = players.slice(0, MAX_PLAYERS);
  const deck = shuffle(seated, rng);
  const goblins = goblinCount(seated.length);
  const roles: Record<string, Role> = Object.fromEntries(
    deck.map((p, i): [string, Role] => [p, i === 0 ? "king" : i < goblins ? "goblin" : "cook"]),
  );
  const marker = Math.floor(rng() * seated.length);
  void now;
  return {
    rules, seated, roles, out: {}, seen: [], phase: "deal", round: 0, marker, head: seated[marker], sous: null,
    specialNext: null, lastHead: null, lastSous: null, ballots: {}, lastVote: null, chaos: 0,
    pantry: dealPantry(rng), bin: [], hand: [], yummy: 0, yucky: 0, served: null, power: null,
    tasted: [], notes: {}, notKing: [], winner: null, autoAt: null,
  };
}

export function markSeen(g: KitchenGame, pid: string, present: Present): void {
  if (g.phase !== "deal") return;
  if (!g.seated.includes(pid)) refuse("You're watching this game");
  if (!g.seen.includes(pid)) g.seen.push(pid);
  if (Ballots.allIn(g.seated, (p) => g.seen.includes(p), present)) beginCooking(g);
}

/** Everyone has seen their card: the first Head Chef steps up. */
export function beginCooking(g: KitchenGame): void {
  if (g.phase !== "deal") refuse("Already cooking");
  startTurn(g, g.seated[g.marker]);
}

function startTurn(g: KitchenGame, head: string): void {
  g.round += 1;
  g.head = head;
  g.sous = null;
  g.ballots = {};
  g.hand = [];
  g.power = null;
  g.autoAt = null;
  g.phase = "nominate";
}

/** The next Head Chef: whoever the "pick" power chose, else the next player round the table. */
function nextHead(g: KitchenGame): void {
  if (g.winner) return finish(g);
  if (g.specialNext && isIn(g, g.specialNext)) {
    const p = g.specialNext;
    g.specialNext = null;
    return startTurn(g, p);
  }
  g.specialNext = null;
  const n = g.seated.length;
  for (let k = 1; k <= n; k++) {
    const i = (g.marker + k) % n;
    if (isIn(g, g.seated[i])) {
      g.marker = i;
      return startTurn(g, g.seated[i]);
    }
  }
}

export function nominate(g: KitchenGame, head: string, sous: string): void {
  if (g.phase !== "nominate") refuse("Not now");
  if (head !== g.head) refuse("Only the Head Chef picks");
  if (!sousChoices(g).includes(sous)) refuse(sous === g.lastSous || sous === g.lastHead ? "They just cooked. Pick someone else!" : "You can't pick them");
  g.sous = sous;
  g.ballots = {};
  g.phase = "vote";
}

export function vote(g: KitchenGame, pid: string, yes: boolean, now: number, present: Present): void {
  if (g.phase !== "vote") refuse("It's not time to vote");
  if (!isIn(g, pid)) refuse("You're out of the kitchen, so you can just watch");
  g.ballots[pid] = yes;
  if (Ballots.allIn(alive(g), Ballots.inBox(g.ballots), present)) closeVote(g, now);
}

/** Count the votes: more yes than no and the pair cooks. */
export function closeVote(g: KitchenGame, now: number): void {
  if (g.phase !== "vote" || !g.sous) refuse("There's no vote right now");
  const cast = Object.values(g.ballots);
  if (!cast.length) refuse("Nobody has voted yet");
  const yes = cast.filter(Boolean).length;
  const passed = yes * 2 > cast.length;
  g.lastVote = { head: g.head, sous: g.sous, ballots: { ...g.ballots }, passed };
  g.phase = "voteResult";
  g.autoAt = now + SHOW_MS;
}

/** After the votes are shown. Yes: cook (or the King is crowned). No: the chaos pot bubbles. */
function afterVote(g: KitchenGame, now: number, rng: Rng): void {
  const v = g.lastVote!;
  if (v.passed) {
    g.chaos = 0;
    if (g.yucky >= KING_DANGER) {
      if (g.roles[v.sous] === "king") {
        g.winner = { side: "goblins", how: "kingCrowned" };
        return finish(g);
      }
      if (!g.notKing.includes(v.sous)) g.notKing.push(v.sous);
    }
    g.lastHead = v.head;
    g.lastSous = v.sous;
    refill(g, rng);
    g.hand = g.pantry.splice(0, 3);
    g.autoAt = null;
    g.phase = "chefDraw";
    return;
  }
  g.chaos += 1;
  if (g.chaos >= CHAOS_AT) {
    refill(g, rng);
    const card = g.pantry.shift()!;
    g.chaos = 0;
    g.lastHead = null;
    g.lastSous = null;
    return serve(g, card, "chaos", now, rng);
  }
  nextHead(g);
}

/** Fewer than 3 cards in the pantry: shuffle the thrown-away cards back in. */
function refill(g: KitchenGame, rng: Rng): void {
  if (g.pantry.length >= 3) return;
  g.pantry = [...g.pantry, ...shuffle(g.bin, rng)];
  g.bin = [];
}

/** The Head Chef throws one of their 3 cards away and passes the other 2. */
export function chefDiscard(g: KitchenGame, pid: string, index: number): void {
  if (g.phase !== "chefDraw") refuse("Not now");
  if (pid !== g.head) refuse("Only the Head Chef has the cards");
  if (!Number.isInteger(index) || index < 0 || index >= g.hand.length) refuse("Pick one of your cards");
  g.bin.push(g.hand.splice(index, 1)[0]);
  g.phase = "sousPick";
}

/** The Sous Chef throws one of their 2 cards away; the other is served. */
export function sousDiscard(g: KitchenGame, pid: string, index: number, now: number, rng: Rng): void {
  if (g.phase !== "sousPick") refuse("Not now");
  if (pid !== g.sous) refuse("Only the Sous Chef has the cards");
  if (!Number.isInteger(index) || index < 0 || index >= g.hand.length) refuse("Pick one of your cards");
  g.bin.push(g.hand.splice(index, 1)[0]);
  const card = g.hand.pop()!;
  g.hand = [];
  serve(g, card, "chefs", now, rng);
}

function serve(g: KitchenGame, card: Card, by: Served["by"], now: number, rng: Rng): void {
  if (card === "yummy") g.yummy += 1;
  else g.yucky += 1;
  g.chaos = 0;
  if (g.yummy >= YUMMY_TO_WIN) g.winner = { side: "cooks", how: "yummy" };
  else if (g.yucky >= YUCKY_TO_WIN) g.winner = { side: "goblins", how: "yucky" };
  const power = !g.winner && card === "yucky" && by === "chefs" && g.rules.powers ? powerBoard(g.seated.length)[g.yucky - 1] : null;
  g.served = { card, by, power };
  refill(g, rng);
  g.phase = "served";
  g.autoAt = now + SHOW_MS;
}

/** After a dish is shown: the game ends, a power starts, or the next Head Chef steps up. */
function afterServed(g: KitchenGame): void {
  if (g.winner) return finish(g);
  const p = g.served?.power ?? null;
  if (!p) return nextHead(g);
  g.power = { kind: p, target: null };
  g.autoAt = null;
  g.phase = "power";
  if (p === "peek") note(g, g.head, { kind: "peek", round: g.round, cards: g.pantry.slice(0, 3) });
}

const note = (g: KitchenGame, pid: string, n: Note) => {
  (g.notes[pid] ??= []).push(n);
};

/** The Head Chef uses their power on someone. */
export function usePower(g: KitchenGame, pid: string, target: string, now: number): void {
  if (g.phase !== "power" || !g.power) refuse("No power to use right now");
  if (pid !== g.head) refuse("Only the Head Chef can do that");
  if (g.power.target !== null) refuse("You already used it");
  if (!powerChoices(g).includes(target)) refuse(g.tasted.includes(target) ? "They've had a taste test already" : "You can't pick them");
  g.power = { ...g.power, target };
  switch (g.power.kind) {
    case "taste":
      g.tasted.push(target);
      note(g, pid, { kind: "taste", round: g.round, target, side: sideOf(g.roles[target]) });
      return;
    case "pick":
      g.specialNext = target;
      g.autoAt = now + SHOW_MS;
      return;
    case "kick":
      g.out[target] = "kicked";
      if (g.roles[target] === "king") g.winner = { side: "cooks", how: "kingKicked" };
      g.autoAt = now + SHOW_MS;
      return;
    case "peek":
      refuse("Just look and tap Done");
  }
}

/** The Head Chef is done with their power (peeked or seen their taste test). */
export function powerDone(g: KitchenGame, pid: string | null): void {
  if (g.phase !== "power" || !g.power) refuse("Not now");
  if (pid !== null && pid !== g.head) refuse("Only the Head Chef can do that");
  if (g.power.kind !== "peek" && g.power.target === null) refuse("Pick someone first");
  nextHead(g);
}

/** The one "keep going" button (the TV or the helper), and what the clock does by itself. */
export function advance(g: KitchenGame, now: number, rng: Rng): void {
  switch (g.phase) {
    case "deal": return beginCooking(g);
    case "vote": return closeVote(g, now);
    case "voteResult": return afterVote(g, now, rng);
    case "served": return afterServed(g);
    case "power":
      if (g.power && (g.power.kind === "peek" || g.power.target !== null)) return nextHead(g);
      return refuse("Waiting for the Head Chef");
    case "over": return refuse("The game is over");
    default: return refuse("Waiting for the chefs");
  }
}

export function tick(g: KitchenGame, now: number, rng: Rng): void {
  if (g.autoAt !== null && now >= g.autoAt) {
    g.autoAt = null;
    advance(g, now, rng);
  }
}

export const nextAlarm = (g: KitchenGame): number | null => g.autoAt;

function finish(g: KitchenGame): void {
  g.phase = "over";
  g.autoAt = null;
  g.hand = [];
}

export function playAgain(g: KitchenGame, players: readonly string[], now: number, rng: Rng): KitchenGame {
  if (g.phase !== "over") refuse("The game isn't over yet");
  return newGame(g.rules, players, now, rng);
}

/** A player left the room. Their card stays secret unless they were the King, and play goes on. */
export function removePlayer(g: KitchenGame, pid: string, now: number, present: Present, rng: Rng): void {
  if (!isIn(g, pid) || g.phase === "over") return;
  g.out[pid] = "left";
  g.seen = g.seen.filter((p) => p !== pid);
  delete g.ballots[pid];
  if (g.specialNext === pid) g.specialNext = null;
  if (g.roles[pid] === "king") {
    g.winner = { side: "cooks", how: "kingLeft" };
    return finish(g);
  }
  const chef = pid === g.head || pid === g.sous;
  switch (g.phase) {
    case "deal":
      if (Ballots.allIn(g.seated.filter((p) => isIn(g, p)), (p) => g.seen.includes(p), present)) beginCooking(g);
      return;
    case "nominate":
    case "vote":
      if (chef) return nextHead(g);
      if (g.phase === "vote" && Object.keys(g.ballots).length && Ballots.allIn(alive(g), Ballots.inBox(g.ballots), present)) closeVote(g, now);
      return;
    case "chefDraw":
    case "sousPick":
      if (!chef) return;
      g.pantry.unshift(...g.hand); // the cards go back on top, unseen by anyone else
      g.hand = [];
      return nextHead(g);
    case "power":
      if (pid === g.head) return nextHead(g);
      return;
    default:
      void rng;
  }
}

// Categories: the domain model. Pure rules, no sockets or room; the caller passes `now`, an `Rng`
// and who is awake, so every rule is unit-testable.
//
// Ubiquitous language:
//   letter    – the round's letter; every answer has to start with it ("the"/"a"/"an" don't count).
//   list      – the round's categories ("An animal", "Something cold", ...).
//   sheet     – one player's answers, one per category, typed in secret while the clock runs.
//   done      – a player says their sheet is finished. Writing ends when everyone awake is done or time is up.
//   review    – the table goes through the list one category at a time, every answer on the big screen.
//   match     – answers that are the same once case, spacing, "the" and a plural "s" are ignored.
//   veto      – a player says an answer doesn't count. More than half of the other players strikes it.
//   strike    – the host or helper rules on an answer (strike or keep), overriding letter check and vetoes.
//   unique    – a valid answer nobody else gave. Only unique answers score (unless "matches score" is on).
//
// The game is one aggregate (CategoriesGame); each command checks its own preconditions and
// throws a Refusal for a user-facing "no".
import { type Seen, remember, freshFirst, Collect, normalize, refuse, shuffle, type Rng } from "../../kit";
import { DECKS, LETTERS, type Category, type DeckLevel } from "./deck";

export type Present = (pid: string) => boolean;

export interface Rules {
  readonly deck: DeckLevel;
  readonly count: number; // categories per round
  readonly seconds: number; // 0 = no clock
  readonly rounds: number;
  readonly matches: boolean; // matching answers score too (1 each; unique 2)
}

export type Phase = "roll" | "write" | "review" | "result" | "gameOver";

export interface Round {
  letter: string;
  cats: Category[];
  seated: string[];
  sheets: Record<string, string[]>; // pid -> answer per category
  window: Collect.Window<true>; // who is done
  review: number; // the category on screen during review
  vetoes: Record<string, string[]>; // `${cat}:${key}` -> voters
  rulings: Record<string, boolean>; // `${cat}:${key}` -> host says valid (true) or struck (false)
  deltas: Record<string, number>;
}

export interface CategoriesGame {
  rules: Rules;
  phase: Phase;
  round: number; // 1-based
  rollUntil: number | null;
  scores: Record<string, number>;
  usedLetters: string[];
  usedCats: string[]; // the room's earlier games included, longest ago first
  r: Round;
}

export const MIN_PLAYERS = 2;
export const ROLL_MS = 3200;
export const MAX_ANSWER = 30;

// ---------- answers ----------

const ARTICLE = /^(the|an|a) /;
const plain = (t: string) => normalize(t.normalize("NFD").replace(/\p{M}/gu, ""));

/** What two answers must share to match: no case, accents, punctuation, leading article or plural s. */
export const answerKey = (t: string): string =>
  plain(t)
    .replace(ARTICLE, "")
    .split(" ")
    .map((w) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w))
    .join(" ");

/** Starts with the letter, with or without its "the"/"a"/"an". */
export const startsRight = (t: string, letter: string): boolean => {
  const p = plain(t);
  const l = letter.toLowerCase();
  return p.startsWith(l) || p.replace(ARTICLE, "").startsWith(l);
};

export interface Group {
  readonly key: string;
  readonly text: string; // as the first author typed it
  readonly authors: string[];
  readonly letterOk: boolean;
  readonly vetoes: string[];
  readonly ruling: boolean | null;
  readonly vetoed: boolean;
  readonly valid: boolean;
  readonly points: number; // for each author
}

const slot = (cat: number, key: string) => `${cat}:${key}`;

/** Vetoes needed to strike: more than half of the players who didn't give that answer. */
export const vetoesNeeded = (seated: number, authors: number): number => Math.floor(Math.max(0, seated - authors) / 2) + 1;

/** Every answer to one category, matches merged, with how it stands. */
export function groupsFor(g: CategoriesGame, cat: number): Group[] {
  const r = g.r;
  const byKey = new Map<string, { text: string; authors: string[] }>();
  for (const pid of r.seated) {
    const text = (r.sheets[pid]?.[cat] ?? "").trim();
    const key = answerKey(text);
    if (!key) continue;
    const e = byKey.get(key);
    if (e) e.authors.push(pid);
    else byKey.set(key, { text, authors: [pid] });
  }
  const groups = [...byKey.entries()].map(([key, { text, authors }]) => {
    const vetoes = (r.vetoes[slot(cat, key)] ?? []).filter((v) => r.seated.includes(v) && !authors.includes(v));
    const ruling = r.rulings[slot(cat, key)] ?? null;
    const letterOk = startsRight(text, r.letter);
    const vetoed = vetoes.length >= vetoesNeeded(r.seated.length, authors.length);
    const valid = ruling ?? (letterOk && !vetoed);
    const points = !valid ? 0 : authors.length === 1 ? (g.rules.matches ? 2 : 1) : g.rules.matches ? 1 : 0;
    return { key, text, authors, letterOk, vetoes, ruling, vetoed, valid, points };
  });
  return groups.sort((a, b) => a.text.localeCompare(b.text));
}

/** Points each seated player earns this round, from every category. */
export function roundPoints(g: CategoriesGame): Record<string, number> {
  const d: Record<string, number> = Object.fromEntries(g.r.seated.map((p) => [p, 0]));
  g.r.cats.forEach((_, i) => {
    for (const grp of groupsFor(g, i)) for (const a of grp.authors) d[a] += grp.points;
  });
  return d;
}

// ---------- dealing ----------

const emptyRound = (): Round => ({
  letter: "A", cats: [], seated: [], sheets: {}, window: Collect.open([], 0, null), review: 0, vetoes: {}, rulings: {}, deltas: {},
});

export function newGame(rules: Rules, players: ReadonlyArray<string>, now: number, rng: Rng, seen: Seen = []): CategoriesGame {
  const g: CategoriesGame = { rules, phase: "roll", round: 0, rollUntil: null, scores: {}, usedLetters: [], usedCats: [...seen], r: emptyRound() };
  deal(g, players, now, rng);
  return g;
}

/** A fresh letter and list for everyone in the room; the letter rolls on the TV, then writing starts. */
export function deal(g: CategoriesGame, players: ReadonlyArray<string>, now: number, rng: Rng): void {
  if (players.length < MIN_PLAYERS) refuse(`Need at least ${MIN_PLAYERS} players`);
  const letters = LETTERS[g.rules.deck].split("");
  if (letters.every((l) => g.usedLetters.includes(l))) g.usedLetters = [];
  const letter = shuffle(letters.filter((l) => !g.usedLetters.includes(l)), rng)[0];
  g.usedLetters.push(letter);
  const deck = DECKS[g.rules.deck];
  const cats = freshFirst(deck, (c) => c.text, g.usedCats, rng).slice(0, g.rules.count);
  g.usedCats = remember(g.usedCats, cats.map((c) => c.text));
  for (const p of players) g.scores[p] ??= 0;
  g.round += 1;
  g.phase = "roll";
  g.rollUntil = now + ROLL_MS;
  g.r = { ...emptyRound(), letter, cats, seated: [...players], sheets: Object.fromEntries(players.map((p) => [p, cats.map(() => "")])) };
}

function startWriting(g: CategoriesGame, now: number): void {
  g.phase = "write";
  g.rollUntil = null;
  g.r.window = Collect.open(g.r.seated, now, g.rules.seconds > 0 ? g.rules.seconds * 1000 : null);
}

// ---------- writing ----------

const mustWrite = (g: CategoriesGame, pid: string) => {
  if (g.phase !== "write") refuse("Pencils down!");
  if (!g.r.seated.includes(pid)) refuse("You're in next round");
};

export function fill(g: CategoriesGame, pid: string, cat: number, text: string): void {
  mustWrite(g, pid);
  if (!Number.isInteger(cat) || cat < 0 || cat >= g.r.cats.length) refuse("No such category");
  g.r.sheets[pid][cat] = text.trim().slice(0, MAX_ANSWER);
}

/** Hand in the whole sheet and say you're done. */
export function finish(g: CategoriesGame, pid: string, answers: ReadonlyArray<string>, now: number, present: Present): void {
  mustWrite(g, pid);
  g.r.sheets[pid] = g.r.cats.map((_, i) => (answers[i] ?? g.r.sheets[pid][i] ?? "").trim().slice(0, MAX_ANSWER));
  g.r.window = Collect.put(g.r.window, pid, true);
  if (Collect.isClosed(g.r.window, now, present)) beginReview(g);
}

/** Time's up (the clock, or the host calling it). */
export function beginReview(g: CategoriesGame): void {
  if (g.phase !== "write") refuse("Not now");
  g.phase = "review";
  g.r.review = 0;
}

// ---------- review ----------

const currentGroup = (g: CategoriesGame, key: string): Group => {
  if (g.phase !== "review") refuse("Not now");
  return groupsFor(g, g.r.review).find((x) => x.key === key) ?? refuse("That answer is gone");
};

/** Toggle your veto on an answer to the category on screen. */
export function veto(g: CategoriesGame, pid: string, key: string): void {
  const grp = currentGroup(g, key);
  if (!g.r.seated.includes(pid)) refuse("You're in next round");
  if (grp.authors.includes(pid)) refuse("That's your own answer!");
  const s = slot(g.r.review, key);
  const now = g.r.vetoes[s] ?? [];
  g.r.vetoes[s] = now.includes(pid) ? now.filter((v) => v !== pid) : [...now, pid];
}

/** The host or helper rules: strike a counting answer, keep a struck one. Ruling the same way twice clears it. */
export function rule(g: CategoriesGame, key: string): void {
  const grp = currentGroup(g, key);
  const s = slot(g.r.review, key);
  const automatic = grp.letterOk && !grp.vetoed;
  const next = !grp.valid;
  if (next === automatic) delete g.r.rulings[s];
  else g.r.rulings[s] = next;
}

export function nextCategory(g: CategoriesGame): void {
  if (g.phase !== "review") refuse("Not now");
  if (g.r.review < g.r.cats.length - 1) {
    g.r.review += 1;
    return;
  }
  settle(g);
}

export function prevCategory(g: CategoriesGame): void {
  if (g.phase !== "review") refuse("Not now");
  g.r.review = Math.max(0, g.r.review - 1);
}

function settle(g: CategoriesGame): void {
  const d = roundPoints(g);
  for (const [p, n] of Object.entries(d)) g.scores[p] = (g.scores[p] ?? 0) + n;
  g.r.deltas = d;
  g.phase = "result";
}

export function nextRound(g: CategoriesGame, players: ReadonlyArray<string>, now: number, rng: Rng): void {
  if (g.phase !== "result") refuse("Not now");
  if (g.round >= g.rules.rounds) {
    g.phase = "gameOver";
    return;
  }
  deal(g, players, now, rng);
}

export function playAgain(g: CategoriesGame, players: ReadonlyArray<string>, now: number, rng: Rng): void {
  if (g.phase !== "gameOver") refuse("Not now");
  g.round = 0;
  g.scores = {};
  deal(g, players, now, rng);
}

// ---------- clock and comings and goings ----------

export function tick(g: CategoriesGame, now: number, present: Present): void {
  if (g.phase === "roll" && g.rollUntil !== null && now >= g.rollUntil) startWriting(g, now);
  if (g.phase === "write" && Collect.isClosed(g.r.window, now, present)) beginReview(g);
}

export const nextAlarm = (g: CategoriesGame): number | null =>
  g.phase === "roll" ? g.rollUntil : g.phase === "write" ? Collect.alarmAt(g.r.window) : null;

export function addPlayer(g: CategoriesGame, pid: string): void {
  g.scores[pid] ??= 0; // plays from the next deal
}

export function removePlayer(g: CategoriesGame, pid: string, now: number, present: Present): void {
  delete g.scores[pid];
  const r = g.r;
  if (!r.seated.includes(pid)) return;
  r.seated = r.seated.filter((p) => p !== pid);
  delete r.sheets[pid];
  delete r.deltas[pid];
  r.window = Collect.unseat(r.window, pid);
  for (const k of Object.keys(r.vetoes)) r.vetoes[k] = r.vetoes[k].filter((v) => v !== pid);
  if (g.phase === "write" && Collect.isClosed(r.window, now, present)) beginReview(g);
}

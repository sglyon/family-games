import { PICTURE_CARDS } from "../deck";
import type { NameGameAct, NameGameView } from "../protocol";
import { ActionError, type Actor, type GameModule, type RoomCtx, type Viewer } from "../types";

// The Name Game: everyone drops names into the hat. Two (or more) teams take turns.
// Round 1: explain it. Round 2: one word only. Round 3: act it out. Same hat every round.

interface Card { id: string; text: string; emoji?: string; by: string | null }

type Phase = "submit" | "ready" | "turn" | "turnEnd" | "roundEnd" | "gameOver";

export interface NameGameState {
  phase: Phase;
  opts: { namesPerPlayer: number; turnSeconds: number; skips: boolean; pictureOnly: boolean };
  cards: Record<string, Card>;
  round: number; // 0..2
  pool: string[]; // card ids still in the hat this round
  scores: number[][]; // [round][team]
  teamTurn: number; // team whose turn is next / now
  rotation: Record<number, number>; // per-team giver pointer
  giver: string | null;
  current: string | null;
  deadline: number | null;
  pausedLeft: number | null;
  turnMs: number; // length of the current/next turn (may be carried-over time)
  turnGot: string[];
  turnSkips: number;
  lastEnd: "time" | "hatEmpty" | "host" | null;
  seq: number;
}

export const ROUNDS = [
  { name: "Explain it", emoji: "🗣️", rule: "Use any words. Don't say the name!" },
  { name: "One word", emoji: "☝️", rule: "Say just ONE word." },
  { name: "Act it out", emoji: "🎭", rule: "No talking! Act it out." },
];

const MIN_CARRY_MS = 5000;

function shuffle<T>(a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function norm(t: string) {
  return t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function rid() {
  return crypto.randomUUID().slice(0, 8);
}

function clampInt(v: unknown, lo: number, hi: number, d: number) {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
}

function pickGiver(ctx: RoomCtx, s: NameGameState, advance: boolean): void {
  const teams = ctx.activeTeams();
  if (teams.length === 0) { s.giver = null; return; }
  if (!teams.includes(s.teamTurn)) s.teamTurn = teams[0];
  const team = s.teamTurn;
  const members = ctx.playersOnTeam(team);
  let idx = s.rotation[team] ?? 0;
  if (advance) idx++;
  // prefer someone who is connected
  for (let k = 0; k < members.length; k++) {
    const p = members[(idx + k) % members.length];
    if (ctx.connected(p.id)) { s.rotation[team] = (idx + k) % members.length; s.giver = p.id; return; }
  }
  s.rotation[team] = idx % members.length;
  s.giver = members[s.rotation[team]].id;
}

function nextTeam(ctx: RoomCtx, s: NameGameState) {
  const teams = ctx.activeTeams();
  if (teams.length === 0) return;
  const i = teams.indexOf(s.teamTurn);
  s.teamTurn = teams[(i + 1) % teams.length];
}

function draw(s: NameGameState) {
  s.current = s.pool.length ? s.pool.shift()! : null;
}

function endTurn(s: NameGameState, now: number, why: "time" | "hatEmpty" | "host") {
  const left = s.deadline ? Math.max(0, s.deadline - now) : 0;
  if (s.current) { s.pool.push(s.current); shuffle(s.pool); }
  s.current = null;
  s.deadline = null;
  s.pausedLeft = null;
  s.lastEnd = why;
  if (why === "hatEmpty") {
    s.turnMs = left; // leftover time carries into the next round for the same giver
    s.phase = s.round >= ROUNDS.length - 1 ? "gameOver" : "roundEnd";
  } else {
    s.phase = "turnEnd";
  }
}

function startRound(s: NameGameState, round: number) {
  s.round = round;
  s.pool = shuffle(Object.keys(s.cards));
}

export const NameGame: GameModule<NameGameState> = {
  id: "namegame",
  title: "The Name Game",
  emoji: "🎩",
  blurb: "Fill the hat with names. Explain, then one word, then act!",
  minPlayers: 2,
  defaultOpts: { namesPerPlayer: 3, turnSeconds: 60, skips: true, pictureOnly: false },

  start(ctx, raw) {
    const opts = {
      namesPerPlayer: clampInt(raw.namesPerPlayer, 1, 6, 3),
      turnSeconds: clampInt(raw.turnSeconds, 10, 180, 60),
      skips: raw.skips !== false,
      pictureOnly: raw.pictureOnly === true,
    };
    const s: NameGameState = {
      phase: "submit", opts, cards: {}, round: 0, pool: [],
      scores: ROUNDS.map(() => Array(ctx.state.teamCount).fill(0)),
      teamTurn: 0, rotation: {}, giver: null, current: null, deadline: null, pausedLeft: null,
      turnMs: opts.turnSeconds * 1000, turnGot: [], turnSkips: 0, lastEnd: null, seq: 0,
    };
    if (opts.pictureOnly) {
      const n = Math.max(8, Object.keys(ctx.state.players).length * opts.namesPerPlayer);
      for (const pc of shuffle([...PICTURE_CARDS]).slice(0, n)) {
        const id = rid();
        s.cards[id] = { id, text: pc.word, emoji: pc.emoji, by: null };
      }
      beginPlay(ctx, s);
    }
    return s;
  },

  tick(ctx, s) {
    if (s.phase === "turn" && s.deadline && ctx.now >= s.deadline) endTurn(s, ctx.now, "time");
  },

  nextAlarm(s) {
    return s.phase === "turn" ? s.deadline : null;
  },

  action(ctx, s, actor, act) {
    const msg = act as NameGameAct;
    const ctl = ctx.isController(actor);
    const pid = actor.kind === "player" ? actor.pid : null;
    const isGiver = pid !== null && pid === s.giver;
    switch (msg.a) {
      case "submit": {
        if (s.phase !== "submit" && s.phase !== "ready") throw new ActionError("Too late to add names");
        if (!pid) throw new ActionError("Only players add names");
        const mine = Object.values(s.cards).filter((c) => c.by === pid);
        if (mine.length >= s.opts.namesPerPlayer) throw new ActionError("You're all done!");
        let text = (msg.text ?? "").trim().slice(0, 40);
        let emoji: string | undefined;
        if (msg.random) {
          const used = new Set(Object.values(s.cards).map((c) => norm(c.text)));
          const choices = PICTURE_CARDS.filter((p) => !used.has(norm(p.word)));
          if (!choices.length) throw new ActionError("Out of picture cards");
          const pc = choices[Math.floor(Math.random() * choices.length)];
          text = pc.word; emoji = pc.emoji;
        }
        if (!norm(text)) throw new ActionError("Type a name first");
        if (Object.values(s.cards).some((c) => norm(c.text) === norm(text)))
          throw new ActionError("Someone already put that in the hat!");
        const id = rid();
        s.cards[id] = { id, text, emoji, by: pid };
        if (s.phase === "ready") s.pool.push(id), shuffle(s.pool);
        return;
      }
      case "unsubmit": {
        if (s.phase !== "submit") throw new ActionError("Too late");
        const c = s.cards[msg.id];
        if (c && c.by === pid) delete s.cards[msg.id];
        return;
      }
      case "fillRandom": {
        // controller tops up everyone who hasn't finished with picture cards
        if (!ctl || s.phase !== "submit") throw new ActionError("Not allowed");
        const used = new Set(Object.values(s.cards).map((c) => norm(c.text)));
        const pool = shuffle(PICTURE_CARDS.filter((p) => !used.has(norm(p.word))));
        for (const p of Object.values(ctx.state.players)) {
          let have = Object.values(s.cards).filter((c) => c.by === p.id).length;
          while (have < s.opts.namesPerPlayer && pool.length) {
            const pc = pool.pop()!; const id = rid();
            s.cards[id] = { id, text: pc.word, emoji: pc.emoji, by: p.id };
            have++;
          }
        }
        return;
      }
      case "beginPlay": {
        if (!ctl || s.phase !== "submit") throw new ActionError("Not allowed");
        if (Object.keys(s.cards).length < 2) throw new ActionError("Put at least 2 names in the hat");
        beginPlay(ctx, s);
        return;
      }
      case "startTurn": {
        if (s.phase !== "ready") throw new ActionError("Not ready");
        if (!isGiver && !ctl) throw new ActionError("It's not your turn");
        s.phase = "turn";
        s.deadline = ctx.now + s.turnMs;
        s.turnGot = []; s.turnSkips = 0;
        draw(s);
        return;
      }
      case "got": {
        if (s.phase !== "turn" || !isGiver) throw new ActionError("Not now");
        if (s.pausedLeft !== null) throw new ActionError("Paused");
        if (!s.current || msg.card !== s.current) return; // stale double-tap
        s.turnGot.push(s.current);
        s.scores[s.round][s.teamTurn] = (s.scores[s.round][s.teamTurn] ?? 0) + 1;
        s.current = null;
        if (s.pool.length === 0) endTurn(s, ctx.now, "hatEmpty");
        else draw(s);
        return;
      }
      case "skip": {
        if (s.phase !== "turn" || !isGiver) throw new ActionError("Not now");
        if (!s.opts.skips) throw new ActionError("No skipping this game");
        if (!s.current || msg.card !== s.current || s.pool.length === 0) return;
        s.pool.push(s.current);
        s.turnSkips++;
        draw(s);
        return;
      }
      case "undo": {
        if (s.phase !== "turn" || !isGiver) throw new ActionError("Not now");
        const last = s.turnGot.pop();
        if (!last) return;
        s.scores[s.round][s.teamTurn]--;
        if (s.current) s.pool.unshift(s.current);
        s.current = last;
        return;
      }
      case "pause": {
        if (!ctl || s.phase !== "turn") throw new ActionError("Not allowed");
        if (s.pausedLeft === null && s.deadline) {
          s.pausedLeft = Math.max(0, s.deadline - ctx.now);
          s.deadline = ctx.now + 24 * 3600_000; // parked far away while paused
        } else if (s.pausedLeft !== null) {
          s.deadline = ctx.now + s.pausedLeft;
          s.pausedLeft = null;
        }
        return;
      }
      case "endTurn": {
        if (!ctl || s.phase !== "turn") throw new ActionError("Not allowed");
        endTurn(s, ctx.now, "host");
        return;
      }
      case "nextTurn": {
        if (s.phase !== "turnEnd") throw new ActionError("Not now");
        if (!ctl && !isGiver) throw new ActionError("Not allowed");
        nextTeam(ctx, s);
        pickGiver(ctx, s, true);
        s.turnMs = s.opts.turnSeconds * 1000;
        s.phase = "ready";
        return;
      }
      case "skipGiver": {
        if (!ctl || s.phase !== "ready") throw new ActionError("Not allowed");
        pickGiver(ctx, s, true);
        return;
      }
      case "nextRound": {
        if (!ctl || s.phase !== "roundEnd") throw new ActionError("Not allowed");
        startRound(s, s.round + 1);
        if (s.turnMs < MIN_CARRY_MS) {
          // not enough leftover time: next team goes with a full turn
          nextTeam(ctx, s); pickGiver(ctx, s, true);
          s.turnMs = s.opts.turnSeconds * 1000;
        }
        s.phase = "ready";
        return;
      }
      case "playAgain": {
        if (!ctl || s.phase !== "gameOver") throw new ActionError("Not allowed");
        s.scores = ROUNDS.map(() => Array(ctx.state.teamCount).fill(0));
        startRound(s, 0);
        nextTeam(ctx, s); pickGiver(ctx, s, true);
        s.turnMs = s.opts.turnSeconds * 1000;
        s.phase = "ready";
        return;
      }
    }
  },

  onLeave(ctx, s, pid) {
    for (const c of Object.values(s.cards)) if (c.by === pid && s.phase === "submit") delete s.cards[c.id];
    if (s.giver === pid && s.phase === "ready") pickGiver(ctx, s, false);
  },

  view(ctx, s, viewer): NameGameView {
    const pid = viewer.kind === "player" ? viewer.pid : null;
    const isGiver = pid !== null && pid === s.giver;
    const ctl = ctx.isController(viewer);
    const totals = ctx.state.teamCount
      ? Array.from({ length: ctx.state.teamCount }, (_, t) => s.scores.reduce((a, r) => a + (r[t] ?? 0), 0))
      : [];
    const submittedBy: Record<string, number> = {};
    for (const c of Object.values(s.cards)) if (c.by) submittedBy[c.by] = (submittedBy[c.by] ?? 0) + 1;
    const showCard = s.phase === "turn" && s.current && isGiver;
    const turnEndReveal = s.phase === "turnEnd" || s.phase === "roundEnd" || s.phase === "gameOver";
    return {
      kind: "namegame",
      phase: s.phase,
      opts: s.opts,
      round: s.round,
      rounds: ROUNDS,
      scores: s.scores,
      totals,
      teamTurn: s.teamTurn,
      giver: s.giver,
      isGiver,
      controller: ctl,
      deadline: s.pausedLeft !== null ? null : s.deadline,
      pausedLeft: s.pausedLeft,
      turnMs: s.turnMs,
      hatCount: s.pool.length + (s.current ? 1 : 0),
      totalCards: Object.keys(s.cards).length,
      submittedBy,
      myCards: pid ? Object.values(s.cards).filter((c) => c.by === pid).map((c) => ({ id: c.id, text: c.text, emoji: c.emoji })) : [],
      card: showCard ? { id: s.current!, text: s.cards[s.current!].text, emoji: s.cards[s.current!].emoji } : null,
      turnGotCount: s.turnGot.length,
      // reveal the names a turn got once it's over (fun on the big screen), or to the giver live
      turnGot: turnEndReveal || isGiver ? s.turnGot.map((id) => ({ text: s.cards[id].text, emoji: s.cards[id].emoji })) : [],
      lastEnd: s.lastEnd,
      canSkip: s.opts.skips && s.pool.length > 0,
    };
  },
};

function beginPlay(ctx: RoomCtx, s: NameGameState) {
  startRound(s, 0);
  const teams = ctx.activeTeams();
  s.teamTurn = teams[Math.floor(Math.random() * Math.max(1, teams.length))] ?? 0;
  pickGiver(ctx, s, false);
  s.turnMs = s.opts.turnSeconds * 1000;
  s.phase = "ready";
}

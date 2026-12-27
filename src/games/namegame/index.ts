import { Schema } from "effect";
import { PICTURE_CARDS } from "../../deck";
import { seenIn, freshFirst, askerOf, bool, Clock, int, normalize, options, refuse, rid, rosterOf, shuffleInPlace, TeamTurns, viewerPid } from "../../kit";
import type { GameModule, RoomCtx } from "../../types";
import { NameGameAct, type NameGameView } from "./protocol";

// The Name Game: everyone drops names into the hat. Two (or more) teams take turns.
// Round 1: explain it. Round 2: one word only. Round 3: act it out. Same hat every round.

interface Card { id: string; text: string; emoji?: string; by: string | null }

type Phase = "submit" | "ready" | "turn" | "turnEnd" | "roundEnd" | "gameOver";

export const Options = options({
  namesPerPlayer: int(1, 6, 3),
  turnSeconds: int(10, 180, 60),
  skips: bool(true),
  pictureOnly: bool(false),
});

export interface NameGameState extends TeamTurns.TeamTurn, Clock.Timer {
  phase: Phase;
  opts: ReturnType<typeof Options.parse>;
  cards: Record<string, Card>;
  round: number; // 0..2
  pool: string[]; // card ids still in the hat this round
  scores: number[][]; // [round][team]
  current: string | null;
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

function draw(s: NameGameState) {
  s.current = s.pool.length ? s.pool.shift()! : null;
}

function endTurn(s: NameGameState, now: number, why: "time" | "hatEmpty" | "host") {
  const left = Clock.remaining(s, now) ?? 0;
  if (s.current) { s.pool.push(s.current); shuffleInPlace(s.pool); }
  s.current = null;
  Object.assign(s, Clock.stopped);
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
  s.pool = shuffleInPlace(Object.keys(s.cards));
}

/** Picture cards to put in the hat, ones this room hasn't had yet first. */
const pictures = (ctx: RoomCtx, inHat: ReadonlyArray<Card> = []) => {
  const used = new Set(inHat.map((c) => normalize(c.text)));
  return freshFirst(PICTURE_CARDS.filter((p) => !used.has(normalize(p.word))), (p) => p.word, seenIn(ctx, "namegame"));
};

/** Picture-only games: a hat full of picture cards nobody wrote. */
function fillHat(ctx: RoomCtx, s: NameGameState) {
  s.cards = {};
  const n = Math.max(8, Object.keys(ctx.state.players).length * s.opts.namesPerPlayer);
  for (const pc of pictures(ctx).slice(0, n)) {
    const id = rid();
    s.cards[id] = { id, text: pc.word, emoji: pc.emoji, by: null };
  }
}

/** Next team, next giver, full-length turn. */
function handOver(ctx: RoomCtx, s: NameGameState) {
  Object.assign(s, TeamTurns.passToNextTeam(rosterOf(ctx), s));
  s.turnMs = s.opts.turnSeconds * 1000;
}

export const NameGame: GameModule<NameGameState, NameGameAct> = {
  id: "namegame",
  title: "The Name Game",
  emoji: "🎩",
  blurb: "Fill the hat with names. Explain, then one word, then act!",
  minPlayers: 2,
  decodeAct: Schema.decodeUnknownOption(NameGameAct),
  defaultOpts: Options.defaults,

  start(ctx, raw) {
    const opts = Options.parse(raw);
    const s: NameGameState = {
      phase: "submit", opts, cards: {}, round: 0, pool: [],
      scores: ROUNDS.map(() => Array(ctx.state.teamCount).fill(0)),
      ...TeamTurns.noTurnYet, ...Clock.stopped, current: null,
      turnMs: opts.turnSeconds * 1000, turnGot: [], turnSkips: 0, lastEnd: null, seq: 0,
    };
    if (opts.pictureOnly) {
      fillHat(ctx, s);
      beginPlay(ctx, s);
    }
    return s;
  },

  tick(ctx, s) {
    if (s.phase === "turn" && Clock.expired(s, ctx.now)) endTurn(s, ctx.now, "time");
  },

  dealt: (s) => Object.values(s.cards).filter((c) => c.emoji).map((c) => c.text),

  waitingOn: (ctx, s) =>
    s.phase === "submit" ? rosterOf(ctx).ids().filter((p) => Object.values(s.cards).filter((c) => c.by === p).length < s.opts.namesPerPlayer)
    : s.phase === "ready" && s.giver ? [s.giver] : [],
  nextAlarm(s) {
    return s.phase === "turn" ? Clock.alarmAt(s) : null;
  },

  action(ctx, s, actor, msg) {
    const who = askerOf(ctx, actor);
    const ctl = who.controller;
    const pid = who.pid;
    const isGiver = who.is(s.giver);
    switch (msg.a) {
      case "submit": {
        if (s.phase !== "submit" && s.phase !== "ready") refuse("Too late to add names");
        if (!pid) return refuse("Only players add names");
        const mine = Object.values(s.cards).filter((c) => c.by === pid);
        if (mine.length >= s.opts.namesPerPlayer) refuse("You're all done!");
        let text = (msg.text ?? "").trim().slice(0, 40);
        let emoji: string | undefined;
        if (msg.random) {
          const [pc] = pictures(ctx, Object.values(s.cards));
          if (!pc) return refuse("Out of picture cards");
          text = pc.word; emoji = pc.emoji;
        }
        if (!normalize(text)) refuse("Type a name first");
        if (Object.values(s.cards).some((c) => normalize(c.text) === normalize(text)))
          refuse("Someone already put that in the hat!");
        const id = rid();
        s.cards[id] = { id, text, emoji, by: pid };
        if (s.phase === "ready") s.pool.push(id), shuffleInPlace(s.pool);
        return;
      }
      case "unsubmit": {
        if (s.phase !== "submit") refuse("Too late");
        const c = s.cards[msg.id];
        if (c && c.by === pid) delete s.cards[msg.id];
        return;
      }
      case "fillRandom": {
        // controller tops up everyone who hasn't finished with picture cards
        if (!ctl || s.phase !== "submit") refuse("Not allowed");
        const pool = pictures(ctx, Object.values(s.cards));
        for (const p of Object.values(ctx.state.players)) {
          let have = Object.values(s.cards).filter((c) => c.by === p.id).length;
          while (have < s.opts.namesPerPlayer && pool.length) {
            const pc = pool.shift()!; const id = rid();
            s.cards[id] = { id, text: pc.word, emoji: pc.emoji, by: p.id };
            have++;
          }
        }
        return;
      }
      case "beginPlay": {
        if (!ctl || s.phase !== "submit") refuse("Not allowed");
        if (Object.keys(s.cards).length < 2) refuse("Put at least 2 names in the hat");
        beginPlay(ctx, s);
        return;
      }
      case "startTurn": {
        if (s.phase !== "ready") refuse("Not ready");
        if (!isGiver && !ctl) refuse("It's not your turn");
        s.phase = "turn";
        Object.assign(s, Clock.running(ctx.now, s.turnMs));
        s.turnGot = []; s.turnSkips = 0;
        draw(s);
        return;
      }
      case "got": {
        if (s.phase !== "turn" || !isGiver) refuse("Not now");
        if (Clock.isPaused(s)) refuse("Paused");
        if (!s.current || msg.card !== s.current) return; // stale double-tap
        s.turnGot.push(s.current);
        s.scores[s.round][s.teamTurn] = (s.scores[s.round][s.teamTurn] ?? 0) + 1;
        s.current = null;
        if (s.pool.length === 0) endTurn(s, ctx.now, "hatEmpty");
        else draw(s);
        return;
      }
      case "skip": {
        if (s.phase !== "turn" || !isGiver) refuse("Not now");
        if (!s.opts.skips) refuse("No skipping this game");
        if (!s.current || msg.card !== s.current || s.pool.length === 0) return;
        s.pool.push(s.current);
        s.turnSkips++;
        draw(s);
        return;
      }
      case "undo": {
        if (s.phase !== "turn" || !isGiver) refuse("Not now");
        const last = s.turnGot.pop();
        if (!last) return;
        s.scores[s.round][s.teamTurn]--;
        if (s.current) s.pool.unshift(s.current);
        s.current = last;
        return;
      }
      case "pause": {
        if (!ctl || s.phase !== "turn") refuse("Not allowed");
        Object.assign(s, Clock.togglePause(s, ctx.now));
        return;
      }
      case "endTurn": {
        if (!ctl || s.phase !== "turn") refuse("Not allowed");
        endTurn(s, ctx.now, "host");
        return;
      }
      case "nextTurn": {
        if (s.phase !== "turnEnd") refuse("Not now");
        if (!ctl && !isGiver) refuse("Not allowed");
        handOver(ctx, s);
        s.phase = "ready";
        return;
      }
      case "skipGiver": {
        if (!ctl || s.phase !== "ready") refuse("Not allowed");
        Object.assign(s, TeamTurns.pickGiver(rosterOf(ctx), s, true));
        return;
      }
      case "nextRound": {
        if (!ctl || s.phase !== "roundEnd") refuse("Not allowed");
        startRound(s, s.round + 1);
        // not enough leftover time: next team goes with a full turn
        if (s.turnMs < MIN_CARRY_MS) handOver(ctx, s);
        s.phase = "ready";
        return;
      }
      case "playAgain": {
        if (!ctl || s.phase !== "gameOver") refuse("Not allowed");
        s.scores = ROUNDS.map(() => Array(ctx.state.teamCount).fill(0));
        if (s.opts.pictureOnly) fillHat(ctx, s);
        startRound(s, 0);
        handOver(ctx, s);
        s.phase = "ready";
        return;
      }
    }
  },

  onLeave(ctx, s, pid) {
    for (const c of Object.values(s.cards)) if (c.by === pid && s.phase === "submit") delete s.cards[c.id];
    if (s.giver === pid && s.phase === "ready") Object.assign(s, TeamTurns.pickGiver(rosterOf(ctx), s, false));
  },

  view(ctx, s, viewer): NameGameView {
    const pid = viewerPid(viewer);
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
      deadline: s.deadline,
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
  const roster = rosterOf(ctx);
  startRound(s, 0);
  Object.assign(s, TeamTurns.pickGiver(roster, { ...s, teamTurn: TeamTurns.randomTeam(roster) }, false));
  s.turnMs = s.opts.turnSeconds * 1000;
  s.phase = "ready";
}

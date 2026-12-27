import { Schema } from "effect";
import { seenIn, freshFirst, askerOf, bool, Clock, int, oneOf, options, refuse, rosterOf, Scores, shuffleInPlace, TeamTurns, viewerPid } from "../../kit";
import type { GameModule, RoomCtx } from "../../types";
import { CHARADES_CARDS, deckFor } from "./deck";
import { CharadesAct, type CharadesOpts, type CharadesView } from "./protocol";

// Charades: teams take turns. The actor sees a picture card on their phone and acts it out,
// no talking; their team shouts guesses. Got it / skip as many cards as fit in the timer.
// Every team acts once per round; most cards after the last round wins.

type Phase = CharadesView["phase"];

export interface CharadesState extends TeamTurns.TeamTurn, Clock.Timer {
  phase: Phase;
  opts: CharadesOpts;
  deck: number[]; // card indices still to draw, front first
  used: number[]; // cards guessed this game (never drawn again until the deck runs dry)
  round: number;
  turnInRound: number;
  teamsInRound: number;
  scores: number[]; // per team
  current: number | null;
  turnMs: number;
  turnGot: number[];
  turnPassed: number[];
  lastEnd: "time" | "host" | null;
  seq: number; // bumps on every draw so a repeated card gets a fresh id
}

export const Options = options({
  turnSeconds: int(10, 180, 60),
  rounds: int(1, 10, 3),
  skips: bool(true),
  deck: oneOf(["easy", "mix", "hard"], "easy"),
  showCategory: bool(true),
});

export const parseOpts = (raw: Record<string, unknown>): CharadesOpts => Options.parse(raw);

const cardId = (s: CharadesState) => `c${s.current}-${s.seq}`;

function draw(s: CharadesState) {
  if (s.deck.length === 0) {
    // Ran dry: reshuffle everything not guessed yet, or the whole deck if all were guessed.
    const all = deckFor(s.opts.deck);
    const fresh = all.filter((i) => !s.used.includes(i) && !s.turnGot.includes(i));
    s.deck = shuffleInPlace(fresh.length ? fresh : all.filter((i) => !s.turnGot.includes(i)));
    if (!fresh.length) s.used = [];
  }
  s.current = s.deck.shift() ?? null;
  s.seq++;
}

function endTurn(s: CharadesState, why: "time" | "host") {
  if (s.current !== null) s.deck.splice(Math.min(3, s.deck.length), 0, s.current); // comes back soon, not next
  s.current = null;
  Object.assign(s, Clock.stopped);
  s.lastEnd = why;
  s.phase = "turnEnd";
}

const isLastTurn = (s: CharadesState) => s.round >= s.opts.rounds - 1 && s.turnInRound >= s.teamsInRound - 1;

function freshGame(ctx: RoomCtx, s: CharadesState) {
  const roster = rosterOf(ctx);
  s.deck = freshFirst(deckFor(s.opts.deck), String, seenIn(ctx, "charades"));
  s.used = [];
  s.round = 0;
  s.turnInRound = 0;
  s.teamsInRound = Math.max(1, roster.activeTeams().length);
  s.scores = Array(ctx.state.teamCount).fill(0);
  Object.assign(s, TeamTurns.pickGiver(roster, { ...s, teamTurn: TeamTurns.randomTeam(roster) }, s.giver !== null));
  s.turnMs = s.opts.turnSeconds * 1000;
  s.turnGot = [];
  s.turnPassed = [];
  s.lastEnd = null;
  s.phase = "ready";
}

const slip = (i: number) => ({ text: CHARADES_CARDS[i].word, emoji: CHARADES_CARDS[i].emoji });

export const Charades: GameModule<CharadesState, CharadesAct> = {
  id: "charades",
  title: "Charades",
  emoji: "🎭",
  blurb: "Act out the card on your phone. No talking!",
  minPlayers: 2,
  decodeAct: Schema.decodeUnknownOption(CharadesAct),
  defaultOpts: Options.defaults,

  start(ctx, raw) {
    const s: CharadesState = {
      phase: "ready", opts: Options.parse(raw), deck: [], used: [], round: 0, turnInRound: 0, teamsInRound: 1,
      scores: [], ...TeamTurns.noTurnYet, ...Clock.stopped, current: null,
      turnMs: 0, turnGot: [], turnPassed: [], lastEnd: null, seq: 0,
    };
    freshGame(ctx, s);
    return s;
  },

  tick(ctx, s) {
    if (s.phase === "turn" && Clock.expired(s, ctx.now)) endTurn(s, "time");
  },

  dealt: (s) => [...s.turnGot, ...s.turnPassed, ...(s.current === null ? [] : [s.current])].map(String),
  waitingOn: (_ctx, s) => (s.phase === "ready" && s.giver ? [s.giver] : []),
  nextAlarm(s) {
    return s.phase === "turn" ? Clock.alarmAt(s) : null;
  },

  action(ctx, s, actor, msg) {
    const who = askerOf(ctx, actor);
    const ctl = who.controller;
    const isGiver = who.is(s.giver);
    switch (msg.a) {
      case "startTurn": {
        if (s.phase !== "ready") refuse("Not ready");
        if (!isGiver && !ctl) refuse("It's not your turn");
        s.phase = "turn";
        Object.assign(s, Clock.running(ctx.now, s.turnMs));
        s.turnGot = [];
        s.turnPassed = [];
        draw(s);
        return;
      }
      case "got": {
        if (s.phase !== "turn" || !isGiver) refuse("Not now");
        if (Clock.isPaused(s)) refuse("Paused");
        if (s.current === null || msg.card !== cardId(s)) return; // stale double-tap
        s.turnGot.push(s.current);
        s.used.push(s.current);
        s.scores[s.teamTurn] = (s.scores[s.teamTurn] ?? 0) + 1;
        draw(s);
        return;
      }
      case "skip": {
        if (s.phase !== "turn" || !isGiver) refuse("Not now");
        if (!s.opts.skips) refuse("No skipping this game");
        if (s.current === null || msg.card !== cardId(s)) return;
        s.turnPassed.push(s.current);
        s.deck.push(s.current); // to the bottom of the deck
        draw(s);
        return;
      }
      case "undo": {
        if (s.phase !== "turn" || !isGiver) refuse("Not now");
        const last = s.turnGot.pop();
        if (last === undefined) return;
        s.used = s.used.filter((i) => i !== last);
        s.scores[s.teamTurn]--;
        if (s.current !== null) s.deck.unshift(s.current);
        s.current = last;
        s.seq++;
        return;
      }
      case "pause": {
        if (!ctl || s.phase !== "turn") refuse("Not allowed");
        Object.assign(s, Clock.togglePause(s, ctx.now));
        return;
      }
      case "endTurn": {
        if (!ctl || s.phase !== "turn") refuse("Not allowed");
        endTurn(s, "host");
        return;
      }
      case "nextTurn": {
        if (s.phase !== "turnEnd") refuse("Not now");
        if (!ctl && !isGiver) refuse("Not allowed");
        if (isLastTurn(s)) { s.phase = "gameOver"; return; }
        const roster = rosterOf(ctx);
        s.turnInRound++;
        if (s.turnInRound >= s.teamsInRound) {
          s.round++;
          s.turnInRound = 0;
          s.teamsInRound = Math.max(1, roster.activeTeams().length);
        }
        Object.assign(s, TeamTurns.passToNextTeam(roster, s));
        s.turnMs = s.opts.turnSeconds * 1000;
        s.phase = "ready";
        return;
      }
      case "skipGiver": {
        if (!ctl || s.phase !== "ready") refuse("Not allowed");
        Object.assign(s, TeamTurns.pickGiver(rosterOf(ctx), s, true));
        return;
      }
      case "playAgain": {
        if (!ctl || s.phase !== "gameOver") refuse("Not allowed");
        freshGame(ctx, s);
        return;
      }
    }
  },

  onJoin(ctx, s) {
    // a new team showing up mid-round gets a turn this round
    s.teamsInRound = Math.max(s.teamsInRound, ctx.activeTeams().length);
  },

  onLeave(ctx, s, pid) {
    if (s.giver === pid && s.phase === "ready") Object.assign(s, TeamTurns.pickGiver(rosterOf(ctx), s, false));
  },

  view(ctx, s, viewer): CharadesView {
    const pid = viewerPid(viewer);
    const isGiver = pid !== null && pid === s.giver;
    const over = s.phase !== "turn";
    const card = s.current !== null ? CHARADES_CARDS[s.current] : null;
    return {
      kind: "charades",
      phase: s.phase,
      opts: s.opts,
      round: s.round,
      turnInRound: s.turnInRound,
      teamsInRound: s.teamsInRound,
      isLastTurn: isLastTurn(s),
      totals: Scores.perTeam(s.scores, ctx.state.teamCount),
      teamTurn: s.teamTurn,
      giver: s.giver,
      isGiver,
      controller: ctx.isController(viewer),
      deadline: s.deadline,
      pausedLeft: s.pausedLeft,
      turnMs: s.turnMs,
      card: s.phase === "turn" && isGiver && card ? { id: cardId(s), text: card.word, emoji: card.emoji, cat: card.cat } : null,
      category: s.phase === "turn" && card && (s.opts.showCategory || isGiver) ? card.cat : null,
      turnGotCount: s.turnGot.length,
      turnGot: s.turnGot.map(slip),
      turnPassed: over || isGiver ? s.turnPassed.map(slip) : [],
      lastEnd: s.lastEnd,
      canSkip: s.opts.skips && s.current !== null,
    };
  },
};

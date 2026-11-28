import { Schema } from "effect";
import { CharadesAct, CharadesOpts, type CharadesView } from "../protocol";
import { ActionError, type GameModule, type RoomCtx } from "../types";
import { CHARADES_CARDS, deckFor } from "./charades-deck";
import { clampInt, nextTeam, pickGiver, randomTeam, shownDeadline, shuffle, togglePause, type TeamTurns, type Timed } from "./turns";

// Charades: teams take turns. The actor sees a picture card on their phone and acts it out,
// no talking; their team shouts guesses. Got it / skip as many cards as fit in the timer.
// Every team acts once per round; most cards after the last round wins.

type Phase = CharadesView["phase"];

export interface CharadesState extends TeamTurns, Timed {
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

const isDeck = Schema.is(CharadesOpts.fields.deck);

export const parseOpts = (raw: Record<string, unknown>): CharadesOpts => ({
  turnSeconds: clampInt(raw.turnSeconds, 10, 180, 60),
  rounds: clampInt(raw.rounds, 1, 10, 3),
  skips: raw.skips !== false,
  deck: isDeck(raw.deck) ? raw.deck : "easy",
  showCategory: raw.showCategory !== false,
});

const cardId = (s: CharadesState) => `c${s.current}-${s.seq}`;

function draw(s: CharadesState) {
  if (s.deck.length === 0) {
    // Ran dry: reshuffle everything not guessed yet, or the whole deck if all were guessed.
    const all = deckFor(s.opts.deck);
    const fresh = all.filter((i) => !s.used.includes(i) && !s.turnGot.includes(i));
    s.deck = shuffle(fresh.length ? fresh : all.filter((i) => !s.turnGot.includes(i)));
    if (!fresh.length) s.used = [];
  }
  s.current = s.deck.shift() ?? null;
  s.seq++;
}

function endTurn(s: CharadesState, why: "time" | "host") {
  if (s.current !== null) s.deck.splice(Math.min(3, s.deck.length), 0, s.current); // comes back soon, not next
  s.current = null;
  s.deadline = null;
  s.pausedLeft = null;
  s.lastEnd = why;
  s.phase = "turnEnd";
}

const isLastTurn = (s: CharadesState) => s.round >= s.opts.rounds - 1 && s.turnInRound >= s.teamsInRound - 1;

function freshGame(ctx: RoomCtx, s: CharadesState) {
  s.deck = shuffle(deckFor(s.opts.deck));
  s.used = [];
  s.round = 0;
  s.turnInRound = 0;
  s.teamsInRound = Math.max(1, ctx.activeTeams().length);
  s.scores = Array(ctx.state.teamCount).fill(0);
  s.teamTurn = randomTeam(ctx);
  pickGiver(ctx, s, s.giver !== null);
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
  defaultOpts: { turnSeconds: 60, rounds: 3, skips: true, deck: "easy", showCategory: true },

  start(ctx, raw) {
    const s: CharadesState = {
      phase: "ready", opts: parseOpts(raw), deck: [], used: [], round: 0, turnInRound: 0, teamsInRound: 1,
      scores: [], teamTurn: 0, rotation: {}, giver: null, current: null, deadline: null, pausedLeft: null,
      turnMs: 0, turnGot: [], turnPassed: [], lastEnd: null, seq: 0,
    };
    freshGame(ctx, s);
    return s;
  },

  tick(ctx, s) {
    if (s.phase === "turn" && s.deadline && ctx.now >= s.deadline) endTurn(s, "time");
  },

  nextAlarm(s) {
    return s.phase === "turn" ? s.deadline : null;
  },

  action(ctx, s, actor, msg) {
    const ctl = ctx.isController(actor);
    const pid = actor.kind === "player" ? actor.pid : null;
    const isGiver = pid !== null && pid === s.giver;
    switch (msg.a) {
      case "startTurn": {
        if (s.phase !== "ready") throw new ActionError("Not ready");
        if (!isGiver && !ctl) throw new ActionError("It's not your turn");
        s.phase = "turn";
        s.deadline = ctx.now + s.turnMs;
        s.turnGot = [];
        s.turnPassed = [];
        draw(s);
        return;
      }
      case "got": {
        if (s.phase !== "turn" || !isGiver) throw new ActionError("Not now");
        if (s.pausedLeft !== null) throw new ActionError("Paused");
        if (s.current === null || msg.card !== cardId(s)) return; // stale double-tap
        s.turnGot.push(s.current);
        s.used.push(s.current);
        s.scores[s.teamTurn] = (s.scores[s.teamTurn] ?? 0) + 1;
        draw(s);
        return;
      }
      case "skip": {
        if (s.phase !== "turn" || !isGiver) throw new ActionError("Not now");
        if (!s.opts.skips) throw new ActionError("No skipping this game");
        if (s.current === null || msg.card !== cardId(s)) return;
        s.turnPassed.push(s.current);
        s.deck.push(s.current); // to the bottom of the deck
        draw(s);
        return;
      }
      case "undo": {
        if (s.phase !== "turn" || !isGiver) throw new ActionError("Not now");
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
        if (!ctl || s.phase !== "turn") throw new ActionError("Not allowed");
        togglePause(s, ctx.now);
        return;
      }
      case "endTurn": {
        if (!ctl || s.phase !== "turn") throw new ActionError("Not allowed");
        endTurn(s, "host");
        return;
      }
      case "nextTurn": {
        if (s.phase !== "turnEnd") throw new ActionError("Not now");
        if (!ctl && !isGiver) throw new ActionError("Not allowed");
        if (isLastTurn(s)) { s.phase = "gameOver"; return; }
        s.turnInRound++;
        if (s.turnInRound >= s.teamsInRound) {
          s.round++;
          s.turnInRound = 0;
          s.teamsInRound = Math.max(1, ctx.activeTeams().length);
        }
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
      case "playAgain": {
        if (!ctl || s.phase !== "gameOver") throw new ActionError("Not allowed");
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
    if (s.giver === pid && s.phase === "ready") pickGiver(ctx, s, false);
  },

  view(ctx, s, viewer): CharadesView {
    const pid = viewer.kind === "player" ? viewer.pid : null;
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
      totals: Array.from({ length: ctx.state.teamCount }, (_, t) => s.scores[t] ?? 0),
      teamTurn: s.teamTurn,
      giver: s.giver,
      isGiver,
      controller: ctx.isController(viewer),
      deadline: shownDeadline(s),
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

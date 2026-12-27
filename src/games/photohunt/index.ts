// Photo Hunt plugged into the room: checks and stores each photo through the room's BlobStore,
// authorizes acts, hands the domain the clock, randomness and roster, and projects per-viewer views
// (names stay off the photos until the results, except on the photographer's own phone).
import { Schema } from "effect";
import { seenIn, askerOf, bool, oneOf, options, refuse, rosterOf, viewerPid } from "../../kit";
import type { BlobStore, GameModule, RoomCtx, Viewer } from "../../types";
import { CHALLENGES, DECKS } from "./challenges";
import * as D from "./domain";
import { MAX_PHOTO_BYTES, PhotoHuntAct, type PhotoCard, type PhotoHuntView } from "./protocol";

export interface PhotoHuntState { game: D.PhotoHunt }

export const Options = options({
  rounds: oneOf([3, 5, 8], 5),
  seconds: oneOf([45, 60, 90, 120], 60),
  teams: bool(false),
  deck: oneOf(DECKS, "mix"),
});

const rng = Math.random;
const people = (ctx: RoomCtx): D.People => rosterOf(ctx);

/** A JPEG the phone shrank, as bytes; refused if it isn't one or is too big. */
export function decodeJpeg(b64: string): Uint8Array {
  if (b64.length > Math.ceil(MAX_PHOTO_BYTES / 3) * 4 + 4) refuse("That photo is too big. Try again");
  let bin: string;
  try { bin = atob(b64); } catch { return refuse("That photo didn't come through. Try again"); }
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  if (bytes.length < 100 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) refuse("That photo didn't come through. Try again");
  return bytes;
}

export function viewFor(g: D.PhotoHunt, viewer: Viewer, ppl: D.People): PhotoHuntView {
  const pid = viewerPid(viewer);
  const mine = pid !== null ? D.entrantOf(g, pid, ppl) : null;
  const scored = g.phase === "results" ? D.scoreRound(g.past[g.past.length - 1]) : null;
  const card = (s: D.Snap): PhotoCard => ({
    id: s.id,
    by: scored || s.by === mine ? s.by : null,
    mine: s.by === mine,
    votes: scored ? (scored.counts[s.id] ?? 0) : null,
    best: scored ? scored.winners.includes(s.id) : false,
  });
  const myHunt = mine !== null ? g.hunt.box[mine] : undefined;
  const hunting = g.phase === "hunt";
  const ch = D.challengeOf(g);
  return {
    kind: "photohunt",
    phase: g.phase,
    round: g.round,
    rounds: g.rules.rounds,
    teams: g.rules.teams,
    challenge: { text: ch.text, emoji: ch.emoji },
    deadline: hunting ? g.hunt.timer.deadline : g.phase === "show" ? g.showTimer.deadline : g.phase === "vote" ? g.vote.timer.deadline : null,
    turnMs: hunting ? g.rules.seconds * 1000 : g.phase === "show" ? g.shown.length * g.showMs : D.VOTE_MS,
    showAt: g.phase === "show" && g.showTimer.deadline !== null ? g.showTimer.deadline - g.shown.length * g.showMs : null,
    showMs: g.showMs,
    seated: hunting ? g.hunt.seated : g.vote.seated,
    done: hunting ? D.inNow(g) : Object.keys(g.vote.box),
    photos: hunting || g.phase === "over" ? [] : D.visible(g.shown).map(card),
    hiddenCount: g.shown.filter((s) => s.hidden).length,
    me: {
      entrant: mine,
      seated: hunting ? mine !== null && g.hunt.seated.includes(mine) : pid !== null && g.vote.seated.includes(pid),
      photo: myHunt?.id ?? null,
      snapper: myHunt?.pid ?? null,
      vote: pid !== null ? (g.vote.box[pid] ?? null) : null,
    },
    deltas: scored ? scored.deltas : {},
    standings: D.standings(g, ppl),
    best: D.bestShots(g).map((b) => ({ id: b.snap.id, by: b.snap.by, round: b.round, challenge: { text: CHALLENGES[b.challenge].text, emoji: CHALLENGES[b.challenge].emoji }, votes: b.votes })),
  };
}

const store = (ctx: RoomCtx): BlobStore => ctx.blobs ?? refuse("Photos aren't available here");

export const PhotoHunt: GameModule<PhotoHuntState, PhotoHuntAct> = {
  id: "photohunt",
  title: "Photo Hunt",
  emoji: "📸",
  blurb: "The TV calls a challenge. Run and snap it with your phone, then vote for the best photo.",
  minPlayers: D.MIN_PLAYERS,
  defaultOpts: Options.defaults,
  decodeAct: Schema.decodeUnknownOption(PhotoHuntAct),
  start: (ctx, raw) => ({ game: D.newGame(Options.parse(raw), people(ctx), ctx.now, rng, seenIn(ctx, "photohunt")) }),
  dealt: (s) => [String(s.game.challenge)],
  action(ctx, s, actor, msg) {
    const who = askerOf(ctx, actor);
    const g = s.game, ppl = people(ctx), now = ctx.now;
    switch (msg.a) {
      case "phSnap": {
        const pid = who.player();
        if (g.phase !== "hunt") refuse("Time's up! Wait for the next challenge");
        const id = store(ctx).put(decodeJpeg(msg.jpeg), "image/jpeg");
        s.game = D.snap(g, pid, id, ppl, now, rng);
        return;
      }
      case "phVote": s.game = D.castVote(g, who.player(), msg.photo, ppl, now); return;
      case "phHide": who.controllerOnly(); s.game = D.hide(g, msg.photo); return;
      case "phStop": who.controllerOnly(); s.game = D.stopHunt(g, now, rng); return;
      case "phVoteNow": who.controllerOnly(); s.game = D.voteNow(g, ppl, now); return;
      case "phReveal": who.controllerOnly(); s.game = D.revealNow(g); return;
      case "phNewChallenge": who.controllerOnly(); s.game = D.newChallenge(g, ppl, now, rng); return;
      case "phNext": who.controllerOnly(); s.game = D.next(g, ppl, now, rng); return;
      case "phAgain": who.controllerOnly(); s.game = D.playAgain(g, ppl, now, rng); return;
    }
  },
  tick: (ctx, s) => { s.game = D.tick(s.game, people(ctx), ctx.now, rng); },
  nextAlarm: (s) => D.nextAlarm(s.game),
  waitingOn: (ctx, s) => D.waitingOn(s.game, people(ctx)),
  onLeave: (ctx, s, pid) => { s.game = D.removePlayer(s.game, pid, people(ctx), ctx.now, rng); },
  blobs: (s) => D.liveIds(s.game),
  view: (ctx, s, viewer) => viewFor(s.game, viewer, people(ctx)),
};

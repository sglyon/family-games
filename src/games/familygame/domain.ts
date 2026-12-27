// Who Said It? — the domain model, as a pure decider.
//
// Ubiquitous language:
//   question   the prompt everyone answers in secret
//   answer     one player's secret answer to the question (one per player per round)
//   family     a group of players led by a head; everyone starts as the head of a family of one
//   head       the only member of a family who can still be guessed (their answer is still open)
//   guesser    the head whose turn it is; they ask another head out loud "did you say ___?"
//   asked      the head the guesser is asking right now; they (or the host) answer yes or no
//   caught     a head whose answer was guessed; they and their whole family join the guesser's family
//   crossed    an answer whose author is known; it can't be guessed again
//
// Memory: once every answer is in, the TV reads the whole list out READ_PASSES times, then the
// list is gone for the rest of the round. Guessers ask from memory; the asked player says whether
// it was theirs (their phone reminds them of their own answer). Only caught answers come back.
//
// Rules: a correct guess catches the target (their family merges into the guesser's) and the
// guesser goes again; a wrong guess hands the turn to the head who was asked. The round ends
// when one family is left; its head wins the round.
//
// The Round is the aggregate. `decide` turns a command into events (or a Rejection) without
// touching state; `evolve` folds one event into the next state. Anything random (question,
// reading order, who starts) is drawn in `decide` from the injected Env and recorded in the
// event, so `evolve` is deterministic and tests can replay a whole round.
import * as Kit from "../../kit";
import { Data, Result, Schema } from "effect";
import { ALL_PICS, DECKS, deckOf, type Prompt } from "./prompts";

// ---------- state ----------

export const Phase = Schema.Literals(["write", "read", "guess", "reveal", "roundOver"]);
export type Phase = typeof Phase.Type;

export const Answer = Schema.Struct({ id: Schema.String, text: Schema.String, emoji: Schema.optional(Schema.String) });
export type Answer = typeof Answer.Type;

export const Options = Schema.Struct({ readAloud: Schema.Boolean, pictures: Schema.Boolean, deck: Schema.Literals(DECKS) });
export type Options = typeof Options.Type;

export const Guess = Schema.Struct({
  guesser: Schema.String,
  target: Schema.String,
  answer: Schema.NullOr(Schema.String), // the target's answer id when they said yes; null on a miss
  correct: Schema.Boolean,
  caught: Schema.Array(Schema.String), // players who joined the guesser's family (empty if wrong)
});
export type Guess = typeof Guess.Type;

export const RoundState = Schema.Struct({
  phase: Phase,
  opts: Options,
  round: Schema.Number,
  prompt: Schema.Struct({ id: Schema.String, text: Schema.String, pics: Schema.optional(Schema.String) }),
  usedPrompts: Schema.Array(Schema.String),
  answers: Schema.Record(Schema.String, Answer), // author pid -> answer (secret until crossed)
  order: Schema.Array(Schema.String), // answer ids, in reading order
  families: Schema.Record(Schema.String, Schema.Array(Schema.String)), // head pid -> members (head excluded)
  crossed: Schema.Array(Schema.String), // answer ids
  guesser: Schema.NullOr(Schema.String),
  asking: Schema.NullOr(Schema.String), // the head the guesser is asking right now
  last: Schema.NullOr(Guess),
  readAt: Schema.NullOr(Schema.Number),
  revealUntil: Schema.NullOr(Schema.Number),
  winner: Schema.NullOr(Schema.String),
  wins: Schema.Record(Schema.String, Schema.Number),
  catches: Schema.Record(Schema.String, Schema.Number),
  turn: Schema.Number, // bumps on every guess, so a stale double-tap can't guess twice
});
export type RoundState = typeof RoundState.Type;

/** How long the TV spends on each answer while reading them out. */
export const READ_STEP_MS = 3200;
/** How many times the TV reads the whole list before it's gone for good. */
export const READ_PASSES = 3;
/** The pause between one read-through and the next. */
export const PASS_GAP_MS = 2600;
/** How long the TV holds a guess result before play moves on. */
export const REVEAL_MS = 4200;
export const MAX_ANSWER = 40;

// ---------- commands ----------

export type Command = Data.TaggedEnum<{
  SubmitAnswer: { readonly pid: string; readonly text: string; readonly emoji?: string };
  WithdrawAnswer: { readonly pid: string };
  NewQuestion: {};
  StartReading: {};
  StartGuessing: {};
  /** The guesser picks who they're asking (null: changed their mind). */
  Ask: { readonly pid: string; readonly target: string | null };
  /** The asked player (or the host, for a player without a phone) says whether it was theirs. */
  Confirm: { readonly said: boolean; readonly turn: number };
  Continue: {};
  PassTurn: {};
  NextRound: {};
  RemovePlayer: { readonly pid: string };
}>;
export const Command = Data.taggedEnum<Command>();

// ---------- events ----------

export type Event = Data.TaggedEnum<{
  AnswerSubmitted: { readonly pid: string; readonly answer: Answer };
  AnswerWithdrawn: { readonly pid: string };
  QuestionChanged: { readonly prompt: Prompt };
  ReadingStarted: { readonly at: number; readonly order: ReadonlyArray<string>; readonly seated: ReadonlyArray<string> };
  GuessingStarted: { readonly guesser: string | null };
  Asked: { readonly target: string | null };
  Guessed: { readonly guess: Guess; readonly at: number };
  RevealEnded: {};
  TurnPassed: { readonly to: string };
  RoundWon: { readonly winner: string };
  RoundStarted: { readonly prompt: Prompt; readonly at: number };
  PlayerRemoved: { readonly pid: string; readonly adoptedBy: string | null };
}>;
export const Event = Data.taggedEnum<Event>();

// ---------- rejections ----------

export class Rejection extends Data.TaggedError("Rejection")<{ readonly message: string }> {}
const no = (message: string) => Result.fail(new Rejection({ message }));
const ok = (...events: Event[]) => Result.succeed(events);

// ---------- environment ----------

export interface Env {
  readonly now: number;
  /** uniform in [0, 1) */
  readonly random: Kit.Rng;
}

export const shuffle = <T>(env: Env, xs: ReadonlyArray<T>): T[] => Kit.shuffle(xs, env.random);

const pickOne = <T>(env: Env, xs: ReadonlyArray<T>): T => Kit.pickOne(xs, env.random);

export const normalize = Kit.normalize;

// ---------- queries on state ----------

export const heads = (s: RoundState): string[] => Object.keys(s.families);
export const isHead = (s: RoundState, pid: string) => pid in s.families;
export const familyOf = (s: RoundState, pid: string): string | null =>
  isHead(s, pid) ? pid : (Object.entries(s.families).find(([, ms]) => ms.includes(pid))?.[0] ?? null);
export const seated = (s: RoundState, pid: string) => familyOf(s, pid) !== null;
export const authorOf = (s: RoundState, answerId: string): string | null =>
  Object.entries(s.answers).find(([, a]) => a.id === answerId)?.[0] ?? null;
export const openAnswers = (s: RoundState) => s.order.filter((id) => !s.crossed.includes(id));
/** How long one read-through of `n` answers takes. */
export const passMs = (n: number) => n * READ_STEP_MS + PASS_GAP_MS;
export const readingEndsAt = (s: RoundState) => (s.readAt === null ? null : s.readAt + READ_PASSES * passMs(s.order.length) - PASS_GAP_MS + 1200);

const freshPrompt = (env: Env, opts: Options, used: ReadonlyArray<string>, current?: string): Prompt => {
  const deck = deckOf(opts.deck).filter((p) => p.id !== current);
  return Kit.freshFirst(deck, (p) => p.id, used, env.random)[0];
};

// ---------- factory ----------

/** `seen`: questions from earlier games in this room (kit/memory.ts), asked last. */
export const start = (env: Env, opts: Options, seen: Kit.Seen = []): RoundState => {
  const prompt = freshPrompt(env, opts, seen);
  return {
    phase: "write", opts, round: 0, prompt, usedPrompts: Kit.remember(seen, [prompt.id]),
    answers: {}, order: [], families: {}, crossed: [], guesser: null, asking: null, last: null,
    readAt: null, revealUntil: null, winner: null, wins: {}, catches: {}, turn: 0,
  };
};

// ---------- decide ----------

/** `controller` is checked by the caller (host screen or helper phone) for table-running commands. */
export const decide = (s: RoundState, cmd: Command, env: Env): Result.Result<Event[], Rejection> =>
  Command.$match(cmd, {
    SubmitAnswer: ({ pid, text, emoji }) => {
      if (s.phase !== "write") return no("Answers are locked in");
      if (s.answers[pid]) return no("You already answered");
      const clean = text.trim().slice(0, MAX_ANSWER);
      if (!normalize(clean)) return no("Type an answer first");
      if (emoji !== undefined && !ALL_PICS.some((p) => p.emoji === emoji && p.word === clean)) return no("Pick a picture");
      const id = Math.floor(env.random() * 36 ** 6).toString(36).padStart(6, "0");
      return ok(Event.AnswerSubmitted({ pid, answer: emoji === undefined ? { id, text: clean } : { id, text: clean, emoji } }));
    },
    WithdrawAnswer: ({ pid }) => {
      if (s.phase !== "write") return no("Answers are locked in");
      return s.answers[pid] ? ok(Event.AnswerWithdrawn({ pid })) : ok();
    },
    NewQuestion: () => {
      if (s.phase !== "write") return no("Too late to change the question");
      return ok(Event.QuestionChanged({ prompt: freshPrompt(env, s.opts, s.usedPrompts, s.prompt.id) }));
    },
    StartReading: () => {
      if (s.phase !== "write") return no("Not now");
      const authors = Object.keys(s.answers);
      if (authors.length < 3) return no("Need at least 3 answers");
      return ok(Event.ReadingStarted({ at: env.now, order: shuffle(env, authors.map((p) => s.answers[p].id)), seated: authors }));
    },
    StartGuessing: () => {
      if (s.phase !== "read") return no("Not now");
      return ok(Event.GuessingStarted({ guesser: s.guesser ?? pickOne(env, heads(s)) }));
    },
    Ask: ({ pid, target }) => {
      if (s.phase !== "guess" || pid !== s.guesser) return no("It's not your turn");
      if (target === pid) return no("Pick someone else");
      if (target !== null && !isHead(s, target)) return no("They've already been caught");
      return ok(Event.Asked({ target }));
    },
    Confirm: ({ said, turn }) => {
      if (s.phase !== "guess" || !s.guesser || !s.asking) return no("Nobody is being asked");
      if (turn !== s.turn) return ok(); // stale double-tap
      const target = s.asking;
      const caught = said ? [target, ...(s.families[target] ?? [])] : [];
      const answer = said ? (s.answers[target]?.id ?? null) : null;
      const events: Event[] = [Event.Guessed({ guess: { guesser: s.guesser, target, answer, correct: said, caught }, at: env.now })];
      if (said && heads(s).length === 2) events.push(Event.RoundWon({ winner: s.guesser }));
      return Result.succeed(events);
    },
    Continue: () => (s.phase === "reveal" ? ok(Event.RevealEnded()) : s.phase === "read" ? ok(Event.GuessingStarted({ guesser: s.guesser ?? pickOne(env, heads(s)) })) : no("Not now")),
    PassTurn: () => {
      if (s.phase !== "guess" || !s.guesser) return no("Not now");
      const hs = heads(s);
      const next = hs[(hs.indexOf(s.guesser) + 1) % hs.length];
      return next === s.guesser ? no("Nobody to pass to") : ok(Event.TurnPassed({ to: next }));
    },
    NextRound: () => {
      if (s.phase !== "roundOver") return no("Finish this round first");
      return ok(Event.RoundStarted({ prompt: freshPrompt(env, s.opts, s.usedPrompts, s.prompt.id), at: env.now }));
    },
    RemovePlayer: ({ pid }) => {
      if (s.phase === "write" || !seated(s, pid)) return s.answers[pid] && s.phase === "write" ? ok(Event.AnswerWithdrawn({ pid })) : ok();
      if (!isHead(s, pid)) return ok(Event.PlayerRemoved({ pid, adoptedBy: null }));
      const others = heads(s).filter((h) => h !== pid);
      // Their family is adopted by whoever has the turn (or the next head along).
      const adoptedBy = s.guesser && s.guesser !== pid ? s.guesser : (others[0] ?? null);
      const events: Event[] = [Event.PlayerRemoved({ pid, adoptedBy })];
      if (others.length === 1 && s.phase !== "roundOver") events.push(Event.RoundWon({ winner: others[0] }));
      return Result.succeed(events);
    },
  });

/** Timer-driven transitions: reading finishes, a reveal ends. */
export const due = (s: RoundState, env: Env): Event[] => {
  const readEnd = readingEndsAt(s);
  if (s.phase === "read" && readEnd !== null && env.now >= readEnd)
    return [Event.GuessingStarted({ guesser: s.guesser ?? pickOne(env, heads(s)) })];
  if (s.phase === "reveal" && s.revealUntil !== null && env.now >= s.revealUntil) return [Event.RevealEnded()];
  return [];
};

/** Who the table is waiting on: anyone who hasn't answered yet, then whoever has the turn. */
export const waitingOn = (s: RoundState, players: ReadonlyArray<string>): string[] =>
  s.phase === "write" ? players.filter((p) => !s.answers[p]) : s.phase === "guess" ? [s.asking ?? s.guesser].filter((p): p is string => !!p) : [];

export const nextDueAt = (s: RoundState): number | null =>
  s.phase === "read" ? readingEndsAt(s) : s.phase === "reveal" ? s.revealUntil : null;

// ---------- evolve ----------

const bump = (r: RoundState["wins"], pid: string, by: number) => ({ ...r, [pid]: (r[pid] ?? 0) + by });

export const evolve = (s: RoundState, e: Event): RoundState => {
  const next = (patch: Partial<RoundState>): RoundState => ({ ...s, ...patch });
  return Event.$match(e, {
    AnswerSubmitted: ({ pid, answer }) => next({ answers: { ...s.answers, [pid]: answer } }),
    AnswerWithdrawn: ({ pid }) => {
      const { [pid]: _, ...rest } = s.answers;
      return next({ answers: rest });
    },
    QuestionChanged: ({ prompt }) => next({ prompt, usedPrompts: Kit.remember(s.usedPrompts, [prompt.id]), answers: {} }),
    ReadingStarted: ({ at, order, seated }) => next({
      phase: "read",
      readAt: at,
      asking: null,
      order,
      families: Object.fromEntries(seated.map((p) => [p, []])),
      // late arrivals who never answered this question don't hold an answer in the game
      answers: Object.fromEntries(seated.map((p) => [p, s.answers[p]])),
    }),
    GuessingStarted: ({ guesser }) => next({ phase: "guess", guesser, asking: null }),
    Asked: ({ target }) => next({ asking: target }),
    Guessed: ({ guess, at }) => {
      const base = next({ phase: "reveal", last: guess, asking: null, revealUntil: at + REVEAL_MS, turn: s.turn + 1 });
      if (!guess.correct) return { ...base, guesser: guess.target };
      const { [guess.target]: _, ...families } = s.families;
      const theirAnswer = guess.answer;
      return {
        ...base,
        families: { ...families, [guess.guesser]: [...(families[guess.guesser] ?? []), ...guess.caught] },
        crossed: theirAnswer ? [...s.crossed, theirAnswer] : s.crossed,
        catches: bump(s.catches, guess.guesser, guess.caught.length),
      };
    },
    RevealEnded: () => next({ phase: s.winner ? "roundOver" : "guess", revealUntil: null }),
    TurnPassed: ({ to }) => next({ guesser: to, asking: null }),
    RoundWon: ({ winner }) => next({ winner, wins: bump(s.wins, winner, 1), phase: s.phase === "reveal" ? "reveal" : "roundOver" }),
    RoundStarted: ({ prompt }) => next({
      phase: "write", round: s.round + 1, prompt, usedPrompts: Kit.remember(s.usedPrompts, [prompt.id]),
      answers: {}, order: [], families: {}, crossed: [], guesser: null, asking: null, last: null,
      readAt: null, revealUntil: null, winner: null, turn: s.turn + 1,
    }),
    PlayerRemoved: ({ pid, adoptedBy }) => {
      const answer = s.answers[pid]?.id;
      const { [pid]: _a, ...answers } = s.answers;
      const orphans = s.families[pid] ?? [];
      const { [pid]: _f, ...rest } = s.families;
      const families = Object.fromEntries(Object.entries(rest).map(([h, ms]) => [h, ms.filter((m) => m !== pid)]));
      if (adoptedBy && families[adoptedBy]) families[adoptedBy] = [...families[adoptedBy], ...orphans];
      return next({
        answers,
        families,
        order: s.order.filter((id) => id !== answer),
        crossed: s.crossed.filter((id) => id !== answer),
        guesser: s.guesser === pid ? adoptedBy : s.guesser,
        asking: s.guesser === pid || s.asking === pid ? null : s.asking,
      });
    },
  });
};

export const evolveAll = (s: RoundState, events: ReadonlyArray<Event>) => events.reduce(evolve, s);

/** decide + evolve in one step: the aggregate's command handler. */
export const handle = (s: RoundState, cmd: Command, env: Env): Result.Result<RoundState, Rejection> =>
  Result.map(decide(s, cmd, env), (events) => evolveAll(s, events));

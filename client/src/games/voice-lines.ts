// Every line the TV reads aloud during a game that doesn't depend on who is playing or what they
// typed: deck questions, prompts, categories and fixed announcer lines. `npm run voices -- --warm`
// asks the Worker for each one, so the TV voice has them ready before the first game night.
// The builders are the same ones the games' cues use, so this list can't drift from what is said.
import { DECKS, LETTERS } from "../../../src/games/categories/deck";
import { RULES } from "../../../src/games/howto";
import { teachScript } from "../../../src/kit/howto";
import { RIDDLES } from "../../../src/games/emoji/riddles";
import { GROWN, KIDS } from "../../../src/games/fictionary/words";
import { QUESTIONS } from "../../../src/games/hotcold/questions";
import { TOPICS } from "../../../src/games/rankit/topics";
import { COLORS } from "../../../src/games/simon/domain";
import { PICTURES, SAY, sayLine, tapLine } from "../../../src/games/hotpotato/deck";
import { CATEGORIES } from "../../../src/games/wordchain/words";
import { DILEMMAS } from "../../../src/games/wouldyou/dilemmas";
import { PLACES } from "../../../src/games/secretloc/places";
import { letterLine } from "./categories";
import { EMOJI_LINES, itsLine, riddleLine } from "./emoji";
import { meansLine, wordLine } from "./fictionary";
import { answerLine } from "./hotcold";
import { numberOneLine } from "./rankit";
import { READY_LINE, callLine, winnersLine } from "./simon";
import * as FreezeLines from "./freeze";
import { POP_LINES } from "./hotpotato";
import * as Bingo from "./bingo";
import { DECKS as BINGO_DECKS, picturesOf as bingoPictures } from "../../../src/games/bingo/deck";
import { ANSWER } from "./twentyq";
import { deckOf as familyDeck } from "../../../src/games/familygame/prompts";
import { PASS_LINES } from "./familygame";
import { chainLine } from "./wordchain";
import { AG_LINES, HIT_LINES, foundLine, theirsLine, wonLine } from "./agentgrid";
import { TEAM_PRESETS } from "../../../src/types";
import { question } from "./wouldyou/view";
import { SL_LINES, placeLine } from "./secretloc";
import { RK_LINES } from "./kitchen";
import { ALL_CARDS } from "../../../src/games/minddial/cards";
import { BET_LINE, RING, cardLine } from "./minddial";
import { CHALLENGES } from "../../../src/games/photohunt/challenges";
import { PLACES as PIN_PLACES } from "../../../src/games/pindrop/places";
import { placeLine as pinLine } from "./pindrop/view";
import { FLAGS } from "../../../src/games/nameflag/flags";
import { WHOSE_LINE, findLine, itsLine as flagLine } from "./nameflag/view";
import { PH_LINES } from "./photohunt/view";

const MOONLIGHT = [
  "Look at your secret card. Don't show anyone!",
  "Night falls on the village. Everyone, look at your own phone and keep it secret.",
  "The foxes came in the night, but the guard dog scared them away. Everyone is safe!",
  "Nobody was caught last night.",
  "Who do you think is a fox? Talk it over.",
  "Vote on your phone. Who should be out?",
  "It's a tie, so nobody is out.",
  "The village wins! All the foxes are found.",
  "The foxes win! They were too sneaky.",
];

import type { VoiceId } from "../../../src/kit/howto";

/** Groups spoken in a voice other than the host's. */
export const VOICE_OF: Readonly<Record<string, VoiceId>> = { moonlight: "moonlight" };

export const voiceLines = (): Record<string, string[]> => {
  const uniq = (xs: Iterable<string>) => [...new Set(xs)];
  const letters = uniq(Object.values(LETTERS).join(""));
  return {
    wouldyou: DILEMMAS.map(question),
    familygame: [...familyDeck("mix").map((p) => p.text), ...PASS_LINES.filter(Boolean), "Nope!"],
    hotcold: QUESTIONS.flatMap((q) => [q.text, answerLine(q.answer)]),
    categories: uniq([...letters.map(letterLine), ...Object.values(DECKS).flat().map((c) => c.text)]),
    twentyq: Object.values(ANSWER).map((a) => a.say),
    simon: [READY_LINE, winnersLine(1), winnersLine(2), ...COLORS.flatMap((color) => [callLine({ color, simon: true }), callLine({ color, simon: false })])],
    emoji: uniq([EMOJI_LINES.write, ...Array.from({ length: 12 }, (_, i) => riddleLine(i + 1)), ...RIDDLES.map((r) => itsLine(r.answer))]),
    fictionary: [...KIDS, ...GROWN].flatMap((w) => [wordLine(w.word, w.kind), meansLine(w.word, w.real)]),
    rankit: uniq(TOPICS.flatMap((t) => t.pool.map((i) => numberOneLine(i.text)))),
    wordchain: Object.values(CATEGORIES).flatMap((c) => [..."ABCDEFGHIJKLMNOPRSTW"].map((l) => chainLine(c.label, l))),
    moonlight: MOONLIGHT,
    teach: uniq(Object.values(RULES).flatMap((r) => teachScript(r).map((l) => l.say))),
    secretloc: [...Object.values(SL_LINES), ...PLACES.flatMap((p) => [placeLine(p.name, "agents"), placeLine(p.name, "spies", 1), placeLine(p.name, "spies", 2)])],
    agentgrid: [...Object.values(HIT_LINES), ...Object.values(AG_LINES), ...TEAM_PRESETS.flatMap((t) => [theirsLine(t.name), foundLine(t.name), wonLine(t.name)])],
    freeze: [FreezeLines.READY_LINE, FreezeLines.REDO_LINE, FreezeLines.NOBODY_LINE, FreezeLines.winnersLine(1), FreezeLines.winnersLine(2), ...[1, 2, 3, 4, 5, 6].map((n) => `${n} ${n === 1 ? "dancer" : "dancers"} lost a life!`)],
    hotpotato: [...PICTURES.map((c) => tapLine(c.a)), ...SAY.map((p) => sayLine(p.a)), ...POP_LINES],
    minddial: [...ALL_CARDS.map(cardLine), BET_LINE, ...Object.values(RING).map((r) => r.say)],
    photohunt: [...CHALLENGES.map((c) => c.text), ...Object.values(PH_LINES)],
    pindrop: PIN_PLACES.map(pinLine),
    nameflag: uniq([WHOSE_LINE, ...FLAGS.flatMap((f) => [findLine(f.name), flagLine(f.name)])]),
    kitchen: [...Object.values(RK_LINES), `${RK_LINES.failed} One more No and it's kitchen chaos!`],
    bingo: uniq([
      ...Object.keys(Bingo.PATTERN).map((p) => Bingo.readyLine(p as keyof typeof Bingo.PATTERN)),
      Bingo.BINGO_LINE, Bingo.winnersLine(1), Bingo.winnersLine(2), Bingo.NOBODY_LINE,
      ...Array.from({ length: 75 }, (_, i) => Bingo.callLine("numbers", 5, i + 1)),
      ...Array.from({ length: 60 }, (_, i) => Bingo.callLine("numbers", 4, i + 1)),
      ...BINGO_DECKS.filter((d) => d !== "numbers" && d !== "mix").flatMap((d) => bingoPictures(d).map((_, k) => Bingo.callLine(d, 5, k))),
    ]),
  };
};

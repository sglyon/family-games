import type * as P from "../../../src/protocol";
import { CategoriesUi } from "./categories";
import { CharadesUi } from "./charades";
import { DoodleUi } from "./doodle/view";
import { EmojiUi } from "./emoji";
import { SecretLocUi } from "./secretloc";
import { KitchenUi } from "./kitchen";
import * as Family from "./familygame";
import { FictionaryUi } from "./fictionary";
import { helperMoonlight, moonOptions, narration, phoneMoonlight, tvMoonlight } from "./moonlight";
import { NameGameUi } from "./namegame";
import { TriviaUi } from "./trivia/view";
import { OddOneOutUi } from "./oddoneout/view";
import { TwoTruthsUi } from "./twotruths";
import { WouldYouUi } from "./wouldyou/view";
import { HotColdUi } from "./hotcold";
import { TwentyQUi } from "./twentyq";
import { RankItUi } from "./rankit";
import { StoryChainUi } from "./storychain";
import { WordChainUi } from "./wordchain";
import { SimonUi } from "./simon";
import { AgentGridUi } from "./agentgrid";
import { FreezeUi } from "./freeze";
import { HotPotatoUi } from "./hotpotato";
import { MindDialUi } from "./minddial";
import { PhotoHuntUi } from "./photohunt/view";
import { PinDropUi } from "./pindrop/view";
import { NameFlagUi } from "./nameflag/view";
import { BingoUi } from "./bingo";
import { helperCap, phoneCap, tvCap, tvCapOptions } from "./thinkingcap/view";
import type { Cue, GameUi, GameUis, H } from "./types";
import { Message } from "../main";
import { cappedNote, seg, yesNo } from "../ui";

const emojiPiece = (emoji: string) => (h: H, _size: string) =>
  h.span([h.Class("gem"), h.AriaHidden(true)], [emoji]);

const ThinkingCapUi: GameUi<P.ThinkingCapView> = {
  tracks: { think: "wagon" },
  piece: emojiPiece("🧢"),
  lobbyOpts: tvCapOptions,
  tv: tvCap,
  phone: phoneCap,
  helper: (m, h, _s, g) => helperCap(m, h, g),
};

const MoonlightUi: GameUi<P.MoonlightView> = {
  teamless: true,
  lobbyNote: (o, n) => cappedNote(n, o.foxes, "fox", "foxes"),
  piece: emojiPiece("🦊"),
  lobbyOpts: (h, o, opt) => moonOptions(h, o, (label, values, current, key, fmt) => seg(h, label, values, current, opt(key), fmt)),
  tv: (m, h, s, g) => tvMoonlight(m.now, h, s, g),
  phone: (m, h, s, _me, g) => phoneMoonlight(m.now, h, s, g),
  helper: (m, h, _s, g) => helperMoonlight(h, g, m.armed),
  cues: (prev, g, { onTv, state }) => {
    const out: Cue[] = [];
    const line = onTv ? narration(state.room, prev, g) : null;
    if (line) out.push({ kind: "say", text: line, voice: "moonlight" });
    if (!onTv && g.phase === "deal" && prev?.phase !== "deal") out.push({ kind: "phone", cue: "secret" }); // your role card
    if (!onTv && prev && prev.phase !== g.phase && (g.phase === "night" || g.phase === "vote")) out.push({ kind: "phone", cue: "nudge" });
    return out;
  },
};

const FamilyGameUi: GameUi<P.FamilyGameView> = {
  teamless: true, // families form during play
  piece: emojiPiece("🗣️"),
  lobbyOpts: (h, o, opt) => [
    seg(h, "Cards", ["categories", "questions", "mix"], o.deck, opt("deck"), (v) => (v === "categories" ? "Categories" : v === "questions" ? "Questions" : "Mix")),
    seg(h, "Read answers aloud", [true, false], o.readAloud, opt("readAloud"), yesNo),
    seg(h, "Picture answers", [true, false], o.pictures, opt("pictures"), yesNo),
  ],
  tv: (m, h, s, g) => Family.tv(h, s, g, m.now, m.armed),
  phone: (m, h, s, me, g) => {
    const text = m.inputs.answer ?? "";
    const guest = { nameKey: "fg:guestName", answerKey: "fg:guestAnswer", name: m.inputs["fg:guestName"] ?? "", answer: m.inputs["fg:guestAnswer"] ?? "" };
    return Family.phone(h, s, me, g, text, (value) => Message.ChangedText({ key: "answer", value, max: 40 }),
      Message.SubmittedText({ key: "answer", act: { t: "act", scope: "game", a: "answer", text: text.trim() } }), guest);
  },
  helper: (m, h, _s, g) => Family.helper(h, g, m.armed),
  helperNeeds: (g) => (g.phase === "guess" && g.asking ? "Yes or no?" : null),
  cues: (prev, g, { onTv, state }) =>
    Family.cues(onTv, prev, g, state).map((c): Cue => (c.kind === "beep" ? { ...c, wave: c.wave as OscillatorType } : c)),
};

/** Client half of each game, keyed by the server view's `kind` (= game id). */
export const GAME_UIS: GameUis = {
  namegame: NameGameUi,
  charades: CharadesUi,
  thinkingcap: ThinkingCapUi,
  moonlight: MoonlightUi,
  familygame: FamilyGameUi,
  trivia: TriviaUi,
  doodle: DoodleUi,
  oddoneout: OddOneOutUi,
  twotruths: TwoTruthsUi,
  wouldyou: WouldYouUi,
  twentyq: TwentyQUi,
  categories: CategoriesUi,
  hotcold: HotColdUi,
  fictionary: FictionaryUi,
  emoji: EmojiUi,
  secretloc: SecretLocUi,
  rankit: RankItUi,
  storychain: StoryChainUi,
  wordchain: WordChainUi,
  simon: SimonUi,
  agentgrid: AgentGridUi,
  freeze: FreezeUi,
  hotpotato: HotPotatoUi,
  minddial: MindDialUi,
  photohunt: PhotoHuntUi,
  bingo: BingoUi,
  kitchen: KitchenUi,
  pindrop: PinDropUi,
  nameflag: NameFlagUi,
};

/** The UI for a server game view, typed to that view. */
export const uiFor = <V extends P.GameView>(g: V): GameUi<V> => GAME_UIS[g.kind] as unknown as GameUi<V>;

/** The UI for a game id from the lobby list (unknown ids have no UI yet). */
export const uiForId = (id: string): GameUi<P.GameView> | undefined => (GAME_UIS as Record<string, GameUi<any>>)[id];

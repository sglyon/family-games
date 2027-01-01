import type { GameModule } from "../types";
import { Categories } from "./categories";
import { Charades } from "./charades";
import { DoodleRelay } from "./doodle/module";
import { EmojiRiddles } from "./emoji";
import { Moonlight } from "./moonlight";
import { FamilyGame } from "./familygame";
import { HotCold } from "./hotcold";
import { Fictionary } from "./fictionary";
import { NameGame } from "./namegame";
import { OddOneOut } from "./oddoneout";
import { ThinkingCap } from "./thinkingcap";
import { Trivia } from "./trivia";
import { TwoTruths } from "./twotruths";
import { WouldYouRather } from "./wouldyou";
import { TwentyQ } from "./twentyq";
import { RankIt } from "./rankit";
import { StoryChain } from "./storychain";
import { WordChain } from "./wordchain";
import { Simon } from "./simon";
import { SecretLoc } from "./secretloc";
import { Kitchen } from "./kitchen";
import { AgentGrid } from "./agentgrid";
import { Freeze } from "./freeze";
import { HotPotato } from "./hotpotato";
import { MindDial } from "./minddial";
import { PhotoHunt } from "./photohunt";
import { PinDrop } from "./pindrop";
import { NameFlag } from "./nameflag";
import { Bingo } from "./bingo";

/** Every game the lobby offers, in picker order. */
export const GAMES: Record<string, GameModule> = {
  [NameGame.id]: NameGame,
  [Charades.id]: Charades,
  [ThinkingCap.id]: ThinkingCap,
  [Trivia.id]: Trivia,
  [Moonlight.id]: Moonlight,
  [FamilyGame.id]: FamilyGame,
  [DoodleRelay.id]: DoodleRelay,
  [OddOneOut.id]: OddOneOut,
  [TwoTruths.id]: TwoTruths,
  [WouldYouRather.id]: WouldYouRather,
  [TwentyQ.id]: TwentyQ,
  [Categories.id]: Categories,
  [HotCold.id]: HotCold,
  [Fictionary.id]: Fictionary,
  [RankIt.id]: RankIt,
  [StoryChain.id]: StoryChain,
  [WordChain.id]: WordChain,
  [Simon.id]: Simon,
  [EmojiRiddles.id]: EmojiRiddles,
  [SecretLoc.id]: SecretLoc,
  [AgentGrid.id]: AgentGrid,
  [Freeze.id]: Freeze,
  [HotPotato.id]: HotPotato,
  [MindDial.id]: MindDial,
  [PhotoHunt.id]: PhotoHunt,
  [Bingo.id]: Bingo,
  [Kitchen.id]: Kitchen,
  [PinDrop.id]: PinDrop,
  [NameFlag.id]: NameFlag,
};

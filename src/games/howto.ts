// Every game's how-to-play sheet, keyed by id. Typed by the GameView union, so a game whose
// view is in src/protocol.ts doesn't compile until its sheet is here. Order = the /rules list.
import type { GameView } from "../protocol";
import type { Rules } from "../kit/howto";
import { rules as categories } from "./categories/howto";
import { rules as charades } from "./charades/howto";
import { rules as doodle } from "./doodle/howto";
import { rules as familygame } from "./familygame/howto";
import { rules as fictionary } from "./fictionary/howto";
import { rules as hotcold } from "./hotcold/howto";
import { rules as moonlight } from "./moonlight/howto";
import { rules as namegame } from "./namegame/howto";
import { rules as oddoneout } from "./oddoneout/howto";
import { rules as thinkingcap } from "./thinkingcap/howto";
import { rules as trivia } from "./trivia/howto";
import { rules as twentyq } from "./twentyq/howto";
import { rules as twotruths } from "./twotruths/howto";
import { rules as wouldyou } from "./wouldyou/howto";
import { rules as emoji } from "./emoji/howto";
import { rules as secretloc } from "./secretloc/howto";
import { rules as rankit } from "./rankit/howto";
import { rules as simon } from "./simon/howto";
import { rules as storychain } from "./storychain/howto";
import { rules as wordchain } from "./wordchain/howto";
import { rules as agentgrid } from "./agentgrid/howto";
import { rules as freeze } from "./freeze/howto";
import { rules as hotpotato } from "./hotpotato/howto";
import { rules as minddial } from "./minddial/howto";
import { rules as photohunt } from "./photohunt/howto";
import { rules as bingo } from "./bingo/howto";
import { rules as pindrop } from "./pindrop/howto";
import { rules as nameflag } from "./nameflag/howto";
import { rules as kitchen } from "./kitchen/howto";

export const RULES: { readonly [K in GameView["kind"]]: Rules } = {
  namegame,
  charades,
  thinkingcap,
  trivia,
  moonlight,
  familygame,
  doodle,
  oddoneout,
  twotruths,
  wouldyou,
  twentyq,
  categories,
  hotcold,
  fictionary,
  rankit,
  storychain,
  wordchain,
  simon,
  emoji,
  secretloc,
  agentgrid,
  freeze,
  hotpotato,
  minddial,
  photohunt,
  bingo,
  kitchen,
  pindrop,
  nameflag,
};

export type RuleId = keyof typeof RULES;
export const ruleIds = Object.keys(RULES) as RuleId[];
export const rulesFor = (id: string): Rules | undefined => (RULES as Record<string, Rules>)[id];

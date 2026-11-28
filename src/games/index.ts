import type { GameModule } from "../types";
import { Moonlight } from "./moonlight";
import { FamilyGame } from "./familygame";
import { NameGame } from "./namegame";
import { ThinkingCap } from "./thinkingcap";
import { Trivia } from "./trivia";

export const GAMES: Record<string, GameModule> = {
  [NameGame.id]: NameGame,
  [ThinkingCap.id]: ThinkingCap,
  [Trivia.id]: Trivia,
  [Moonlight.id]: Moonlight,
  [FamilyGame.id]: FamilyGame,
};

import type { GameModule } from "../types";
import { NameGame } from "./namegame";
import { ThinkingCap } from "./thinkingcap";
import { Trivia } from "./trivia";

export const GAMES: Record<string, GameModule> = {
  [NameGame.id]: NameGame,
  [ThinkingCap.id]: ThinkingCap,
  [Trivia.id]: Trivia,
};

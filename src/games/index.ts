import type { GameModule } from "../types";
import { NameGame } from "./namegame";
import { ThinkingCap } from "./thinkingcap";

export const GAMES: Record<string, GameModule> = {
  [NameGame.id]: NameGame,
  [ThinkingCap.id]: ThinkingCap,
};

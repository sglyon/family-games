import type { GameModule } from "../types";
import { Moonlight } from "./moonlight";
import { FamilyGame } from "./familygame";
import { NameGame } from "./namegame";
import { ThinkingCap } from "./thinkingcap";

export const GAMES: Record<string, GameModule> = {
  [NameGame.id]: NameGame,
  [ThinkingCap.id]: ThinkingCap,
  [Moonlight.id]: Moonlight,
  [FamilyGame.id]: FamilyGame,
};

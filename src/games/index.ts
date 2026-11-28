import type { GameModule } from "../types";
import { DoodleRelay } from "./doodle/module";
import { Moonlight } from "./moonlight";
import { NameGame } from "./namegame";
import { ThinkingCap } from "./thinkingcap";

export const GAMES: Record<string, GameModule> = {
  [NameGame.id]: NameGame,
  [ThinkingCap.id]: ThinkingCap,
  [Moonlight.id]: Moonlight,
  [DoodleRelay.id]: DoodleRelay,
};

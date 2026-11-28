import type { GameModule } from "../types";
import { DoodleRelay } from "./doodle/module";
import { NameGame } from "./namegame";

export const GAMES: Record<string, GameModule> = {
  [NameGame.id]: NameGame,
  [DoodleRelay.id]: DoodleRelay,
};

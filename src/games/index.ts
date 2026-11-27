import type { GameModule } from "../types";
import { NameGame } from "./namegame";

export const GAMES: Record<string, GameModule> = {
  [NameGame.id]: NameGame,
};

import type { GameModule } from "../types";
import { NameGame } from "./namegame";
import { Trivia } from "./trivia";

export const GAMES: Record<string, GameModule> = {
  [NameGame.id]: NameGame,
  [Trivia.id]: Trivia,
};

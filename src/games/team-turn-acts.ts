// The turn controls shared by the timed team card games (The Name Game, Charades): start the
// clock, got it / skip / undo a card, pause, end the turn, hand over, skip a giver, play again.
import { Schema } from "effect";
import { gameAct } from "../kit/protocol";

export const teamTurnActs = [
  gameAct("startTurn"),
  gameAct("got", { card: Schema.String }),
  gameAct("skip", { card: Schema.String }),
  gameAct("undo"),
  gameAct("pause"),
  gameAct("endTurn"),
  gameAct("nextTurn"),
  gameAct("skipGiver"),
  gameAct("playAgain"),
] as const;

export const TeamTurnAct = Schema.Union(teamTurnActs);
export type TeamTurnAct = typeof TeamTurnAct.Type;

import { defineRules } from "../../kit/howto";

export const rules = defineRules({
  title: "Hot or Cold",
  emoji: "🌡️",
  players: "2 to 30 or more",
  goal: "Guess the number closest to the real answer.",
  steps: [
    { text: "The big screen asks a question with a number answer, like \"How many legs does a spider have?\"", shot: "guess" },
    { text: "Type your guess on the number pad on your phone and tap Lock it in.", shot: "guess" },
    { text: "The big screen shows everyone's guess on a heat strip, then drops in the real answer." },
    { text: "Your phone shows how hot your guess was, from cold to bullseye!", shot: "result" },
  ],
  scoring: [
    "🎯 Bullseye: 5 points. 🔥 On fire: 4. Hot: 3. Warm: 2. Cool: 1. Cold: 0.",
    "2 more points for the closest guess.",
    "Most points at the end wins.",
  ],
  tips: ["With the \"don't go over\" option, a guess above the answer gets nothing.", "Some questions are about the players in the room!"],
});

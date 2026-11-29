import { defineRules } from "../../kit/howto";

export const rules = defineRules({
  title: "Word Chain",
  emoji: "🔗",
  players: "2 to 30 or more",
  goal: "Keep the chain going and be the last one still in.",
  steps: [
    { text: "The big screen shows a category, like animals, and a letter.", shot: "wait" },
    { text: "On your turn, type a word in the category that starts with that letter, before the clock runs out.", shot: "turn" },
    { text: "Your word's last letter is the next player's first letter: cat, tiger, rabbit… No word twice!" },
    { text: "Miss the clock and you lose a heart. Lose all your hearts and you're out." },
    { text: "Think a word doesn't count? Tap 👎 on it. If most players agree, its writer loses a heart instead." },
  ],
  scoring: ["No points: the last player with hearts left wins."],
  tips: ["Little ones can turn on 🧸 picture help to pick from four pictures on their turn.", "Q, X and Z are skipped, so \"fox\" hands on O."],
});

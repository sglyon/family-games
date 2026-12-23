import { defineRules } from "../../kit/howto";

export const rules = defineRules({
  title: "Rank It",
  emoji: "🪜",
  players: "2 to 30 or more",
  goal: "Guess how the ranker put the things in order.",
  steps: [
    { text: "The big screen shows a topic, like \"Pizza toppings, yummiest to yuckiest\", and four or five things." },
    { text: "One player is the ranker. They put the things in order on their phone, in secret.", shot: "rank" },
    { text: "Everyone else guesses the ranker's order. Tap the things from top to bottom, then tap Lock it in. Tap one again to take it back.", shot: "guess" },
    { text: "The big screen shows the ranker's order next to what everyone guessed. A check mark means they got that spot.", shot: "reveal" },
    { text: "Then someone else is the ranker." },
  ],
  scoring: [
    "1 point for every spot you got right, and 2 more if you got them all.",
    "The ranker scores as much as their best guesser.",
  ],
  tips: ["In Match the family mode there is no ranker. Everyone ranks, and you score for matching the family's average."],
});

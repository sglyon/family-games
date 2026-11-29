import { defineRules } from "../../kit/howto";

export const rules = defineRules({
  title: "Emoji Riddles",
  emoji: "🧩",
  players: "2 to 30 or more",
  goal: "Figure out what the emoji spell, faster than everyone else.",
  steps: [
    { text: "The big screen shows a row of emoji that spell something, like 🦁👑 for The Lion King.", shot: "guess" },
    { text: "Type what you think it is on your phone and send it. Try as many times as you like. A near miss says So close!", shot: "guess" },
    { text: "Stuck? Hints come out one at a time: what kind of thing it is, then letter tiles, then the first letters." },
    { text: "Can't type yet? Tap Pick from 4 instead and choose one answer.", shot: "pick" },
    { text: "When time is up, the big screen shows the answer and who got it first.", shot: "reveal" },
  ],
  scoring: [
    "10 points with no hints out, then 8, 6, 4 as hints come out.",
    "3, 2 and 1 extra points for the first three to get it.",
    "Picking from 4 is worth 3 points.",
  ],
  tips: ["Say the emoji out loud. Sometimes they sound like the answer!", "With Write your own, you make a riddle first and score when others get it."],
});

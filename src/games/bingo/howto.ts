import { defineRules } from "../../kit/howto";

export const rules = defineRules({
  title: "Family Bingo",
  emoji: "🎱",
  players: "1 to 30 or more",
  goal: "Be the first to fill the pattern on your card and tap BINGO.",
  steps: [
    { text: "Everyone gets their own bingo card on their phone. No phone? A grown-up's phone can hold your card too.", shot: "card" },
    { text: "The big screen calls a number or a picture. Find it on your card and tap it to put a dot on it.", shot: "daub" },
    { text: "The big screen shows what to get: a line, the four corners, an X, the edge all around, or the whole card." },
    { text: "Got it? Tap the big BINGO button! It lights up when your dots make the pattern.", shot: "bingo" },
    { text: "The game checks your card. If someone else gets it on the same call, you both win the round." },
  ],
  scoring: ["Win a round, get a point. New cards every round. Most points at the end wins."],
  tips: [
    "Little ones: switch on Auto dots and the card fills itself. You still tap BINGO!",
    "The free square in the middle is already done.",
    "The helper can pause, or pick Call by tap so the grown-up calls the next one.",
  ],
});

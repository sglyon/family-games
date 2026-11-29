import { defineRules } from "../../kit/howto";

export const rules = defineRules({
  title: "Two Truths and a Lie",
  emoji: "🤥",
  players: "3 or more",
  goal: "Spot everyone's lie, and fool them with yours.",
  steps: [
    { text: "Write three things about you on your phone. Two are true and one is made up. Tap 🤥 on the made-up one.", shot: "write" },
    { text: "One at a time, the big screen shows a player's three things and reads them out." },
    { text: "Everyone else votes on their phone: which one is the lie? Tap 🔊 to hear them again.", shot: "vote" },
    { text: "The big screen stamps LIE on the made-up one and shows who fell for what.", shot: "reveal" },
  ],
  scoring: ["1 point for spotting the lie.", "1 point to the writer for every player they fooled."],
  tips: ["The starter ideas help: \"I have been to…\", \"My favorite…\".", "The best lies sound true, and the best truths sound made up!"],
});

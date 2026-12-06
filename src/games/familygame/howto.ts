import { defineRules } from "../../kit/howto";

export const rules = defineRules({
  title: "Who Said It?",
  emoji: "🗣️",
  players: "3 or more",
  goal: "Remember who said what, and win everyone over to your family.",
  steps: [
    { text: "The big screen asks a question, like \"Name a candy bar.\" Everyone answers in secret on their phone. Type it, or tap a picture.", shot: "answer" },
    { text: "The big screen reads all the answers out loud three times. Listen hard: after that, the list is gone for good!" },
    { text: "On your turn, tap the person you want to ask. Then ask them out loud: \"Did you say ___?\"", shot: "ask" },
    { text: "Their phone shows them their own answer, and they tap Yes or Nope. No phone? A grown-up taps it for them.", shot: "asked" },
    { text: "Yes? They join your family, and you go again. Nope? Now it's their turn.", shot: "result" },
    { text: "When everyone is in one family, that family wins the round." },
  ],
  scoring: ["No points: the last family standing wins."],
  tips: [
    "No phone? A grown-up's phone can answer for you: fill in your name and your answer under theirs.","Pick an answer nobody would expect from you.", "Whisper with your family: together you remember more.", "When someone joins your family, so does everyone already in theirs."],
});

import { defineRules } from "../../kit/howto";

export const rules = defineRules({
  title: "Who Said It?",
  emoji: "🗣️",
  players: "3 or more",
  goal: "Win everyone over to your family by guessing who said what.",
  steps: [
    { text: "The big screen asks a question, like \"Name a candy bar.\" Everyone answers in secret on their phone. Type it, or tap a picture.", shot: "answer" },
    { text: "The big screen reads all the answers out loud. Listen carefully, and remember them!" },
    { text: "On your turn, pick an answer and pick the person you think said it. Ask them out loud: \"Did you say this?\"", shot: "ask" },
    { text: "Right? They join your family, and you go again. Wrong? Now it's their turn.", shot: "result" },
    { text: "When everyone is in one family, that family wins the round." },
  ],
  scoring: ["No points: the last family standing wins."],
  tips: [
    "No phone? A grown-up's phone can answer for you: fill in your name and your answer under theirs.","Pick an answer nobody would expect from you.", "When someone joins your family, so does everyone already in theirs."],
});

import { defineRules } from "../../kit/howto";

export const rules = defineRules({
  title: "Categories",
  emoji: "🔤",
  players: "2 to 30 or more",
  goal: "Think of answers that start with the letter, and that nobody else thinks of.",
  steps: [
    { text: "The big screen rolls a letter and gives a list, like \"An animal\" or \"Something cold\".", shot: "write" },
    { text: "On your phone, write one answer for each thing on the list. It has to start with the letter! Hurry before the spinner runs out.", shot: "write" },
    { text: "Then the big screen goes through the list, one at a time, with everyone's answers." },
    { text: "Think an answer doesn't count? Tap 👎 on it. If most players agree, it's crossed out.", shot: "check" },
  ],
  scoring: [
    "1 point for each answer nobody else gave.",
    "Answers that match someone else's score nothing (or 1 point with the \"same answers score\" option).",
    "Most points at the end wins.",
  ],
  tips: ["\"The Bears\" and \"bear\" count as the same answer.", "The host or helper can tap an answer to cross it out or keep it."],
});

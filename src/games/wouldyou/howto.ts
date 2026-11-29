import { defineRules } from "../../kit/howto";

export const rules = defineRules({
  title: "Would You Rather",
  emoji: "⚖️",
  players: "3 or more",
  goal: "Guess which side most of the family will pick.",
  steps: [
    { text: "The big screen shows two choices, like \"Fly\" or \"Be invisible\", and reads them out.", shot: "pick" },
    { text: "On your phone, tap the side YOU would pick.", shot: "pick" },
    { text: "Then tap the side you think MOST people picked.", shot: "guess" },
    { text: "The big screen splits everyone into two piles. The bigger pile wins the ribbon!", shot: "reveal" },
  ],
  scoring: ["1 point if you guessed which side most people picked.", "If it's a tie, every guess counts."],
  tips: ["Nobody sees your pick until the reveal, so be honest!"],
});

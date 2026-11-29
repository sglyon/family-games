import { defineRules } from "../../kit/howto";

export const rules = defineRules({
  title: "Thinking Cap",
  emoji: "🧢",
  players: "2 or more, in 2 to 4 teams",
  goal: "Guess the word on your own forehead, as many as you can before time runs out.",
  steps: [
    { text: "When it's your turn, your phone says so. Tap Start and hold the phone on your forehead, screen facing out.", shot: "your-turn" },
    { text: "You can't see the card, but your team can! They give you clues. Don't peek at the big screen, it never shows the card.", shot: "card" },
    { text: "Got it? Tip the phone down. Want to pass? Tip it up. A new card comes up each time." },
    { text: "Your teammates can tap Got it, Pass or Oops on their own phones too.", shot: "team" },
  ],
  scoring: ["1 point for every card you guess.", "The team with the most points after every turn wins."],
  tips: ["On an iPhone, tap Start and allow motion so tipping works.", "Clue-givers can act things out, make sounds, or say rhyming words. Just don't say the word!"],
});
